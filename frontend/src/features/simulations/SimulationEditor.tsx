import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CurriculumBoard } from '../curriculum/components/CurriculumBoard'
import '../curriculum/styles/curriculum.css'
import type { Simulation } from './simulationStorage'

interface SimulationEditorProps {
  simulation: Simulation
  onSave: (simulation: Simulation) => void
  onClose: () => void
}

function SimulationDialog({ titleId, onClose, children }: { titleId: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  return <dialog ref={dialog} className="simulation-reset-dialog" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose() }}>{children}</dialog>
}

type SimulationHistory = {
  past: Simulation[]
  present: Simulation
  future: Simulation[]
}

export function SimulationEditor({ simulation, onSave, onClose }: SimulationEditorProps) {
  const [history, setHistory] = useState<SimulationHistory>({ past: [], present: simulation, future: [] })
  const [name, setName] = useState(simulation.name)
  const [confirmReset, setConfirmReset] = useState(false)
  const draft = history.present
  const originalSemesters = draft.curriculum?.originalSemesters
  const extraSemesters = originalSemesters
    ? draft.semesters.filter(semester => !originalSemesters.includes(semester))
    : []
  const removableSemester = extraSemesters.filter(semester => !draft.courses.some(course => course.semester === semester)).at(-1)
  const canReset = Boolean(originalSemesters &&
    draft.courses.every(course => course.originalSemester !== undefined) &&
    (extraSemesters.length || draft.courses.some(course =>
      course.semester !== course.originalSemester || course.hypothetical !== null,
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

  function record(change: (previous: Simulation) => Simulation) {
    setHistory(({ past, present, future }) => {
      const next = change(present)
      return next === present ? { past, present, future } : { past: [...past, present], present: next, future: [] }
    })
  }

  function undo() {
    setHistory(({ past, present, future }) => {
      const previous = past.at(-1)
      return previous
        ? { past: past.slice(0, -1), present: previous, future: [present, ...future] }
        : { past, present, future }
    })
  }

  function redo() {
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
    if (!canReset || !originalSemesters) return
    record(previous => ({
      ...previous,
      semesters: [...originalSemesters],
      courses: previous.courses.map(course => ({
        ...course,
        semester: course.originalSemester ?? course.semester,
        hypothetical: null,
      })),
    }))
    setConfirmReset(false)
  }

  return <>
    <form className="simulation-editor" onSubmit={event => {
      event.preventDefault()
      if (name.trim()) onSave({ ...draft, name: name.trim() })
    }}>
      <div className="simulation-editor-header">
        <label>
          Nombre de la simulación
          <input value={name} required maxLength={80} autoFocus={!simulation.name}
            onChange={event => setName(event.target.value)} />
        </label>
        <div className="simulation-actions">
          <button type="submit" disabled={!name.trim()}>Guardar simulación</button>
          <button type="button" className="secondary" onClick={onClose}>Cancelar</button>
        </div>
      </div>
      {!originalSemesters && <p role="status">La malla original de este plan no está disponible. Puedes consultar el plan guardado.</p>}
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
      <div className="curriculum-page simulation-curriculum">
        <CurriculumBoard semesters={semesters} prerequisites={draft.curriculum?.prerequisites ?? []} />
      </div>
    </form>
    {confirmReset && <SimulationDialog titleId="simulation-reset-title" onClose={() => setConfirmReset(false)}>
      <h2 id="simulation-reset-title">¿Restablecer la simulación?</h2>
      <p>Las materias volverán a sus semestres originales. Se quitarán los semestres añadidos y las notas hipotéticas.</p>
      <p>Se conservarán el nombre y las notas oficiales. Podés deshacer esta acción antes de guardar.</p>
      <div className="simulation-actions">
        <button type="button" className="secondary" autoFocus onClick={() => setConfirmReset(false)}>Cancelar</button>
        <button type="button" onClick={reset}>Sí, restablecer</button>
      </div>
    </SimulationDialog>}
  </>
}
