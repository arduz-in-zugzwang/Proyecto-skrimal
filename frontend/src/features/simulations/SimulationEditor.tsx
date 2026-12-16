import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ActiveCurriculum } from '../../types/curriculum'
import { CurriculumBoard, type CourseDetailContext } from '../curriculum/components/CurriculumBoard'
import { getPersonalCurriculum } from '../curriculum/services/curriculumApi'
import '../curriculum/styles/curriculum.css'
import { SIMULATION_NAME_LIMIT, isTransferred, type Simulation } from './simulationStorage'
import { SimulationDialog } from './SimulationDialog'
import { SimulationGradePanel } from './SimulationGradePanel'
import { MAX_CREDITS, MIN_CREDITS, prerequisitePairs, validatePlanning, type PlanningIssue } from './simulationValidation'

interface SimulationEditorProps {
  simulation: Simulation
  detailContext: CourseDetailContext
  initialTrajectory?: ActiveCurriculum
  scope: string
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

export function SimulationEditor({
  simulation, detailContext, initialTrajectory, scope, lockedCourses, failedAttempts, onSave, onClose,
}: SimulationEditorProps) {
  const trajectoryId = useId()
  const preferenceKey = `skrimal:trajectory-visible:${scope}`
  const [showTrajectory, setShowTrajectory] = useState(() => {
    try {
      return window.localStorage.getItem(preferenceKey) !== 'false'
    } catch {
      return true
    }
  })
  const trajectoryQuery = useQuery({
    queryKey: ['simulation-trajectory', scope],
    queryFn: ({ signal }) => getPersonalCurriculum(signal),
    enabled: !initialTrajectory,
  })
  const trajectory = initialTrajectory ?? trajectoryQuery.data
  const trajectoryPositions = useMemo(() => new Map(trajectory?.semestres.flatMap(semester =>
    semester.materias.map(course => [course.id, { semester, status: course.estado_resumen }] as const),
  )), [trajectory])

  function toggleTrajectory() {
    const visible = !showTrajectory
    setShowTrajectory(visible)
    try {
      window.localStorage.setItem(preferenceKey, String(visible))
    } catch {
      // La comparación sigue disponible aunque el navegador bloquee el almacenamiento.
    }
  }
  const [history, setHistory] = useState<SimulationHistory>({ past: [], present: simulation, future: [] })
  const [name, setName] = useState(simulation.name)
  const [hasSaved, setHasSaved] = useState(Boolean(simulation.name))
  const [saveFailed, setSaveFailed] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [blockedIssues, setBlockedIssues] = useState<PlanningIssue[]>([])
  const draft = history.present
  const pairs = useMemo(() => prerequisitePairs(draft.curriculum?.prerequisites ?? [],
    new Set(draft.courses.filter(course => isTransferred(course.official)).map(course => course.id))),
  [draft.curriculum, draft.courses])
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
      (!lockedCourses.has(course.id) && course.semester !== course.originalSemester) || course.hypothetical !== null || !!course.scenario,
    )))
  const semesters = useMemo(() => draft.semesters.map(semester => ({
    id: semester,
    numero: semester,
    etiqueta: draft.curriculum?.labels?.[String(semester)],
    materias: draft.courses.filter(course => course.semester === semester).map(course => {
      const trajectoryData = trajectoryPositions.get(course.id)
      const origin = trajectoryData?.semester
      return {
        id: course.id,
        nombre: course.name,
        codigo: course.code,
        estado_resumen: trajectoryData?.status,
        area: { nombre: course.area },
        movedFrom: origin && origin.numero !== semester
          ? origin.etiqueta ?? `Semestre ${origin.numero}`
          : undefined,
      }
    }),
  })), [draft.semesters, draft.courses, draft.curriculum, trajectoryPositions])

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

  function checkChange(candidate: Simulation, destination?: number) {
    const oldSeverity = new Map(planning.issues.map(issue => [issue.key, issue.severity]))
    const issues = validatePlanning(candidate, pairs).issues.filter(item =>
      item.key === `credits:${destination}` || item.severity > (oldSeverity.get(item.key) ?? 0),
    )
    setBlockedIssues(issues)
    return issues.length === 0
  }

  function moveCourse(courseId: number, semester: number) {
    if (!editMode || !canMoveCourse(courseId)) return
    setSelectedCourseId(courseId)
    const course = draft.courses.find(item => item.id === courseId)
    if (!course || course.semester === semester || !draft.semesters.includes(semester)) return
    const candidate = {
      ...draft,
      courses: draft.courses.map(item => item.id === courseId ? { ...item, semester } : item),
    }
    if (checkChange(candidate, semester)) record(() => candidate)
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
    setBlockedIssues([])
    record(previous => {
      const semesters = new Set(previous.semesters)
      let next = Math.floor(Math.max(0, ...(previous.curriculum?.originalSemesters ?? previous.semesters))) + 1
      while (semesters.has(next)) next += 1
      return { ...previous, semesters: [...previous.semesters, next].sort((a, b) => a - b) }
    })
  }

  function removeSemester(semester: number) {
    setBlockedIssues([])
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
      scenario: null,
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
      {(editMode || blockedIssues.length > 0 || (failedAttempts ?? 0) >= 11 ||
        (hasCatalogData && (planning.issues.length > 0 || planning.underMinimum.size > 0))) &&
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
                {draft.curriculum?.labels?.[String(semester)] ?? `Semestre ${semester}`} · {planning.semesters.get(semester)?.credits} créditos
              </option>)}
            </select>
          </label>
          : <p role="status">{selectedCourse.name} está acreditada y debe permanecer en su semestre.</p>)
          : <p>Selecciona una materia para elegir su semestre o arrástrala en la malla.</p>)}
        {blockedIssues.length > 0 && <div className="simulation-blocked" role="alert">
          <p><strong>Cambio bloqueado.</strong> Se conservó la distribución anterior.</p>
          <ul>{blockedIssues.map(issue => <li key={issue.key}>{issue.message}</li>)}</ul>
        </div>}
        {hasCatalogData && planning.issues.length > 0 && <details open className="simulation-blocked">
          <summary>Incumplimientos en este plan</summary>
          <ul>{planning.issues.map(issue => <li key={issue.key}>{issue.message}</li>)}</ul>
        </details>}
        {hasCatalogData && planning.underMinimum.size > 0 && <p className="simulation-warning" role="status">
          <strong>Menos de {MIN_CREDITS} créditos.</strong>{' '}
          {planning.underMinimum.size === 1 ? 'Semestre' : 'Semestres'} {[...planning.underMinimum].join(', ')}.
          Puedes mover materias y guardar con este aviso.
        </p>}
        </section>}
      <button type="button" className="secondary" aria-expanded={showTrajectory} aria-controls={trajectoryId}
        onClick={toggleTrajectory}>
        {showTrajectory ? 'Ocultar mi trayectoria' : 'Mostrar mi trayectoria'}
      </button>
      <div className={`simulation-comparison${showTrajectory ? ' is-expanded' : ''}`}>
        <section className="simulation-trajectory" id={trajectoryId} aria-label="Mi trayectoria" hidden={!showTrajectory}>
          {showTrajectory && <>
            <h2>Mi trayectoria actual</h2>
            {trajectory && <div className="curriculum-page simulation-curriculum">
              <CurriculumBoard semesters={trajectory.semestres} prerequisites={trajectory.prerrequisitos}
                detailContext={{ ...detailContext, readOnly: true }} />
            </div>}
            {!initialTrajectory && trajectoryQuery.isError && <div role="alert">
              <p>No se pudo actualizar tu trayectoria.</p>
              <button type="button" onClick={() => void trajectoryQuery.refetch()}>Reintentar</button>
            </div>}
            {!trajectory && trajectoryQuery.isPending && <p role="status">Cargando tu trayectoria…</p>}
          </>}
        </section>
        <section className="simulation-plan" aria-label="Simulación">
          <h2>Simulación</h2>
          <div className="curriculum-page simulation-curriculum">
            <CurriculumBoard semesters={semesters} prerequisites={draft.curriculum?.prerequisites ?? []}
              detailContext={editMode ? undefined : { ...detailContext, renderSimulation: detail =>
                <SimulationGradePanel key={detail.id} detail={detail}
                  saved={draft.courses.find(course => course.id === detail.id)?.scenario}
                  onChange={scenario => record(previous => ({ ...previous, courses: previous.courses.map(course =>
                    course.id === detail.id ? { ...course, scenario, hypothetical: scenario?.possible ? scenario.average : null } : course) }))} /> }}
              onSelectCourse={setSelectedCourseId} canDragCourse={canMoveCourse}
              onMoveCourse={editMode ? moveCourse : undefined}
              semesterSummary={hasCatalogData ? semester => {
                const credits = planning.semesters.get(semester)?.credits ?? 0
                const missing = MIN_CREDITS - credits
                return <>
                  {credits} / {MAX_CREDITS} créditos
                  {!!planning.semesters.get(semester)?.recognized && <span>
                    {' · '}{planning.semesters.get(semester)?.recognized} créditos convalidados (fuera de la carga)
                  </span>}
                  {planning.underMinimum.has(semester) && <span className="simulation-semester-warning">
                    {missing === 1 ? 'Falta 1 crédito para llegar al mínimo' : `Faltan ${missing} créditos para llegar al mínimo`}
                  </span>}
                </>
              } : undefined}
              toolbarStart={<div className="simulation-board-modes" role="group" aria-label="Modo de la malla">
                <button type="button" aria-pressed={!editMode} onClick={() => { setEditMode(false); setBlockedIssues([]) }}>Explorar malla</button>
                <button type="button" aria-pressed={editMode} disabled={!canEdit}
                  onClick={() => setEditMode(true)}>Mover materias</button>
              </div>}
            />
          </div>
        </section>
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
