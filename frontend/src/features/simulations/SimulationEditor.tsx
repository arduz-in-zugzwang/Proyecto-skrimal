import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CurriculumBoard } from '../curriculum/components/CurriculumBoard'
import '../curriculum/styles/curriculum.css'
import { SIMULATION_NAME_LIMIT, type Simulation } from './simulationStorage'
import { SimulationDialog } from './SimulationDialog'
import { MAX_CREDITS, MIN_CREDITS, prerequisitePairs, validatePlanning } from './simulationValidation'

interface SimulationEditorProps {
  simulation: Simulation
  lockedCourses: ReadonlySet<number> | null
  failedAttempts: number | null
  onSave: (simulation: Simulation) => boolean
  onClose: () => void
}

type SimulationHistory = {
  past: Simulation[]
  present: Simulation
  future: Simulation[]
}

export function SimulationEditor({ simulation, lockedCourses, failedAttempts, onSave, onClose }: SimulationEditorProps) {
  const [history, setHistory] = useState<SimulationHistory>({ past: [], present: simulation, future: [] })
  const [name, setName] = useState(simulation.name)
  const [hasSaved, setHasSaved] = useState(Boolean(simulation.name))
  const [saveFailed, setSaveFailed] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [moveError, setMoveError] = useState('')
  const draft = history.present
  const pairs = useMemo(() => prerequisitePairs(draft.curriculum?.prerequisites ?? []), [draft.curriculum])
  const planning = useMemo(() => validatePlanning(draft, pairs), [draft, pairs])
  const hasCatalogData = Boolean(draft.curriculum && draft.courses.every(course => course.credits !== undefined))
  const canEdit = hasCatalogData && lockedCourses !== null
  const canSavePlan = hasCatalogData && planning.issues.length === 0
  const trimmedName = name.trim()
  const validName = trimmedName.length > 0 && trimmedName.length <= SIMULATION_NAME_LIMIT
  const lastSaved = useRef({ draft: simulation, name: simulation.name })
  const originalSemesters = draft.curriculum?.originalSemesters
  const selectedCourse = draft.courses.find(course => course.id === selectedCourseId)
  const extraSemesters = originalSemesters
    ? draft.semesters.filter(semester => !originalSemesters.includes(semester))
    : []
  const removableSemester = extraSemesters.filter(semester => !draft.courses.some(course => course.semester === semester)).at(-1)
  const canRemoveExtraOnReset = extraSemesters.some(semester =>
    !draft.courses.some(course => course.semester === semester && lockedCourses?.has(course.id)),
  )
  const canReset = Boolean(originalSemesters && lockedCourses && canEdit &&
    draft.courses.every(course => course.originalSemester !== undefined) &&
    (canRemoveExtraOnReset || draft.courses.some(course =>
      (!lockedCourses.has(course.id) && course.semester !== course.originalSemester) || course.hypothetical !== null,
    )))
  const semesters = useMemo(() => draft.semesters.map(semester => ({
    id: semester,
    numero: semester,
    materias: draft.courses.filter(course => course.semester === semester).map(course => ({
      id: course.id,
      nombre: course.name,
      codigo: course.code,
      area: { nombre: course.area },
    })),
  })), [draft.semesters, draft.courses])

  const save = useCallback(() => {
    if (!validName || !canSavePlan) return
    if (lastSaved.current.draft === draft && lastSaved.current.name === trimmedName) return
    const success = onSave({ ...draft, name: trimmedName })
    setSaveFailed(!success)
    if (success) {
      lastSaved.current = { draft, name: trimmedName }
      setHasSaved(true)
    }
  }, [draft, trimmedName, validName, canSavePlan, onSave])

  useEffect(() => {
    if (hasSaved) save()
  }, [hasSaved, save])

  function canMoveCourse(courseId: number) {
    return canEdit && !lockedCourses?.has(courseId)
  }

  function checkChange(candidate: Simulation) {
    const oldSeverity = new Map(planning.issues.map(issue => [issue.key, issue.severity]))
    const issue = validatePlanning(candidate, pairs).issues.find(item =>
      item.severity > (oldSeverity.get(item.key) ?? 0),
    )
    setMoveError(issue?.message ?? '')
    return !issue
  }

  function moveCourse(courseId: number, semester: number) {
    if (!editMode || !canMoveCourse(courseId)) return
    setSelectedCourseId(courseId)
    const course = draft.courses.find(item => item.id === courseId)
    if (!course || course.semester === semester || !draft.semesters.includes(semester)) return
    const destinationCredits = (planning.semesters.get(semester)?.credits ?? 0) + (course.credits ?? 0)
    if (destinationCredits > MAX_CREDITS) {
      setMoveError(`El semestre ${semester} tendría ${destinationCredits} créditos. El máximo es ${MAX_CREDITS}.`)
      return
    }
    const candidate = {
      ...draft,
      courses: draft.courses.map(item => item.id === courseId ? { ...item, semester } : item),
    }
    if (checkChange(candidate)) record(() => candidate)
  }

  function record(change: (previous: Simulation) => Simulation) {
    setHistory(({ past, present, future }) => {
      const next = change(present)
      return next === present ? { past, present, future } : { past: [...past, present], present: next, future: [] }
    })
  }

  function undo() {
    const target = history.past.at(-1)
    if (!target || !checkChange(target)) return
    setHistory(({ past, present, future }) => {
      const previous = past.at(-1)
      return previous
        ? { past: past.slice(0, -1), present: previous, future: [present, ...future] }
        : { past, present, future }
    })
  }

  function redo() {
    const target = history.future[0]
    if (!target || !checkChange(target)) return
    setHistory(({ past, present, future }) => {
      const next = future[0]
      return next
        ? { past: [...past, present], present: next, future: future.slice(1) }
        : { past, present, future }
    })
  }

  function addSemester() {
    record(previous => {
      const semesters = new Set(previous.semesters)
      let next = Math.max(0, ...(previous.curriculum?.originalSemesters ?? previous.semesters)) + 1
      while (semesters.has(next)) next += 1
      return { ...previous, semesters: [...previous.semesters, next].sort((a, b) => a - b) }
    })
  }

  function removeSemester(semester: number) {
    record(previous => {
      const original = previous.curriculum?.originalSemesters
      if (!original || original.includes(semester) || previous.courses.some(course => course.semester === semester)) {
        return previous
      }
      return { ...previous, semesters: previous.semesters.filter(number => number !== semester) }
    })
  }

  function reset() {
    if (!canReset || !originalSemesters || !lockedCourses) return
    const courses = draft.courses.map(course => ({
      ...course,
      semester: lockedCourses.has(course.id) ? course.semester : course.originalSemester ?? course.semester,
      hypothetical: null,
    }))
    const occupied = new Set(courses.map(course => course.semester))
    const candidate = {
      ...draft,
      semesters: draft.semesters.filter(semester => originalSemesters.includes(semester) || occupied.has(semester)),
      courses,
    }
    if (checkChange(candidate)) record(() => candidate)
    setConfirmReset(false)
  }

  return <>
    <form className="simulation-editor" onSubmit={event => {
      event.preventDefault()
      save()
    }}>
      <div className="simulation-editor-header">
        <label>
          Nombre de la simulación
          <input value={name} required maxLength={SIMULATION_NAME_LIMIT} autoFocus={!simulation.name}
            aria-describedby="simulation-save-note"
            onChange={event => setName(event.target.value)} />
        </label>
        <div className="simulation-actions">
          {(!hasSaved || saveFailed) && <button type="submit" disabled={!validName || !canSavePlan}>
            {hasSaved ? 'Reintentar guardado' : 'Guardar simulación'}
          </button>}
          <button type="button" className="secondary" onClick={onClose}>{hasSaved ? 'Volver a simulaciones' : 'Cancelar'}</button>
        </div>
      </div>
      <p id="simulation-save-note" role="status">
        {hasCatalogData && !canSavePlan
          ? 'Corrige los incumplimientos del plan para guardar los cambios.'
          : !hasSaved
          ? `Ponle un nombre de hasta ${SIMULATION_NAME_LIMIT} caracteres y pulsa «Guardar simulación» para conservar este plan. Los cambios siguientes se guardarán automáticamente.`
          : validName
            ? (saveFailed ? 'Hay cambios pendientes de guardar.' : 'Los cambios se guardan automáticamente.')
            : 'Escribe un nombre para guardar los cambios pendientes.'}
      </p>
      {!originalSemesters && <p role="status">La malla original de este plan no está disponible.</p>}
      {!hasCatalogData && <p role="alert">Faltan créditos del catálogo activo. Vuelve a abrir la simulación para habilitar los movimientos.</p>}
      {lockedCourses === null && <p role="alert">No se pudo verificar qué materias están acreditadas. Vuelve a abrir la simulación para habilitar los movimientos.</p>}
      <div className="simulation-edit-tools">
        <div className="simulation-semester-actions" role="group" aria-label="Semestres">
          <button type="button" className="secondary" disabled={removableSemester === undefined}
            aria-label={removableSemester === undefined ? 'Quitar semestre' : `Quitar semestre ${removableSemester}`}
            title={removableSemester === undefined ? 'Solo se pueden quitar semestres adicionales vacíos' : `Quitar semestre ${removableSemester}`}
            onClick={() => { if (removableSemester !== undefined) removeSemester(removableSemester) }}>−</button>
          <output aria-live="polite">{draft.semesters.length} semestres</output>
          <button type="button" className="secondary" disabled={!originalSemesters} aria-label="Añadir semestre"
            title="Añadir semestre" onClick={addSemester}>+</button>
        </div>
        <div className="simulation-history-actions" role="group" aria-label="Historial de cambios">
          <button type="button" className="secondary" disabled={!history.past.length} onClick={undo}>Deshacer</button>
          <button type="button" className="secondary" disabled={!history.future.length} onClick={redo}>Rehacer</button>
          <button type="button" className="secondary" disabled={!canReset} onClick={() => setConfirmReset(true)}>
            Restablecer simulación
          </button>
        </div>
      </div>
      {(editMode || moveError || (failedAttempts ?? 0) >= 11 || (hasCatalogData && planning.issues.length > 0)) &&
        <section className="simulation-move-controls" aria-label="Movimientos y avisos">
        <h2>Movimientos y avisos</h2>
        {(failedAttempts ?? 0) >= 11 && <p className="simulation-warning" role="status">
          <strong>Límite de reprobaciones excedido.</strong> El historial oficial registra {failedAttempts} reprobaciones. El límite es 10.
        </p>}
        {editMode && (selectedCourse ? (canMoveCourse(selectedCourse.id)
          ? <label>
            Mover {selectedCourse.name} a otro semestre
            <select value={selectedCourse.semester}
              onChange={event => moveCourse(selectedCourse.id, Number(event.target.value))}>
              {draft.semesters.map(semester => <option key={semester} value={semester}>
                Semestre {semester} · {planning.semesters.get(semester)?.credits} créditos
              </option>)}
            </select>
          </label>
          : <p role="status">{selectedCourse.name} está acreditada y debe permanecer en su semestre.</p>)
          : <p>Selecciona una materia para elegir su semestre o arrástrala en la malla.</p>)}
        {moveError && <p className="simulation-blocked" role="alert"><strong>Cambio bloqueado.</strong> {moveError}</p>}
        {hasCatalogData && planning.issues.length > 0 && <details open className="simulation-blocked">
          <summary>Incumplimientos en este plan</summary>
          <ul>{planning.issues.map(issue => <li key={issue.key}>{issue.message}</li>)}</ul>
        </details>}
        {editMode && planning.warnings.length > 0 && <p className="simulation-warning" role="status">
          <strong>Menos de {MIN_CREDITS} créditos.</strong> Semestres {planning.warnings.join(', ')}.
        </p>}
        </section>}
      <div className="curriculum-page simulation-curriculum">
        <CurriculumBoard semesters={semesters} prerequisites={draft.curriculum?.prerequisites ?? []}
          onSelectCourse={setSelectedCourseId} canDragCourse={canMoveCourse}
          onMoveCourse={editMode ? moveCourse : undefined}
          semesterSummary={hasCatalogData ? semester => `${planning.semesters.get(semester)?.credits} / ${MAX_CREDITS} créditos` : undefined}
          toolbarStart={<div className="simulation-board-modes" role="group" aria-label="Modo de la malla">
            <button type="button" aria-pressed={!editMode} onClick={() => { setEditMode(false); setMoveError('') }}>Explorar malla</button>
            <button type="button" aria-pressed={editMode} disabled={!canEdit}
              onClick={() => setEditMode(true)}>Mover materias</button>
          </div>}
        />
      </div>
    </form>
    {confirmReset && <SimulationDialog titleId="simulation-reset-title" onClose={() => setConfirmReset(false)}>
      <h2 id="simulation-reset-title">¿Restablecer la simulación?</h2>
      <p>Las materias que puedes mover volverán a sus semestres originales. Se quitarán los semestres adicionales vacíos y las notas hipotéticas.</p>
      <p>Puedes deshacer esta acción desde el editor.</p>
      <div className="simulation-actions">
        <button type="button" className="secondary" autoFocus onClick={() => setConfirmReset(false)}>Cancelar</button>
        <button type="button" onClick={reset}>Sí, restablecer</button>
      </div>
    </SimulationDialog>}
  </>
}
