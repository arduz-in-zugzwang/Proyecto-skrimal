import './simulations.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { authenticatedGet } from '../../api/authenticated'
import { readableError } from '../../api/client'
import { endpoints } from '../../api/endpoints'
import { useAcademicContext } from '../../stores/academicContextStore'
import { useAccess } from '../../stores/authStore'
import type { ActiveCurriculum } from '../../types/curriculum'
import type { CourseDetailContext } from '../curriculum/components/CurriculumBoard'
import { getActiveCurriculum, getPersonalCurriculum } from '../curriculum/services/curriculumApi'
import { SimulationEditor } from './SimulationEditor'
import { SimulationGallery } from './SimulationGallery'
import { accreditedCourses, createSimulation, deleteSimulations, readSimulations, restoreSimulationCurriculum, saveSimulation, simulationScope, type OfficialGrades, type Simulation } from './simulationStorage'

async function getOfficialRecord(signal: AbortSignal) {
  const record = await authenticatedGet<{ notas: OfficialGrades; reprobaciones: number }>(
    endpoints.activeGrades + '?resumen=1', signal,
  )
  if (!record.notas || !Number.isInteger(record.reprobaciones)) {
    throw new Error('El historial académico no incluye el resumen de reprobaciones.')
  }
  return record
}

function loadSaved(scope: string) {
  try {
    const { simulations, invalid } = readSimulations(scope)
    return {
      simulations,
      error: invalid ? 'Algunas simulaciones guardadas no se pudieron leer.' : '',
      available: true,
    }
  } catch {
    return { simulations: [], error: 'El navegador no permite acceder a las simulaciones guardadas.', available: false }
  }
}

function SimulationWorkspace({ scope, career, detailContext }: { scope: string; career: string; detailContext: CourseDetailContext }) {
  const [saved, setSaved] = useState(() => loadSaved(scope))
  const [editing, setEditing] = useState<{
    simulation: Simulation
    trajectory?: ActiveCurriculum
    lockedCourses: ReadonlySet<number> | null
    failedAttempts: number | null
  } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)

  useEffect(() => {
    function refresh(event: StorageEvent) {
      if (event.key === null || event.key.startsWith(scope)) setSaved(loadSaved(scope))
    }
    window.addEventListener('storage', refresh)
    return () => {
      pending.current?.abort()
      window.removeEventListener('storage', refresh)
    }
  }, [scope])

  async function startSimulation() {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setError('')
    setLoading(true)
    try {
      const [curriculum, record] = await Promise.all([
        getPersonalCurriculum(controller.signal),
        getOfficialRecord(controller.signal),
      ])
      if (!curriculum.semestres.some(semester => semester.materias.length)) {
        setError('La malla de esta carrera todavía no tiene materias cargadas.')
        return
      }
      if (!controller.signal.aborted) {
        setEditing({
          simulation: createSimulation(curriculum, record.notas),
          trajectory: curriculum,
          lockedCourses: accreditedCourses(record.notas),
          failedAttempts: record.reprobaciones,
        })
      }
    } catch (err) {
      if (!controller.signal.aborted) setError(readableError(err))
    } finally {
      const aborted = controller.signal.aborted
      controller.abort()
      pending.current = null
      if (!aborted) setLoading(false)
    }
  }

  async function openSimulation(simulation: Simulation) {
    if (pending.current) return
    setError('')
    const controller = new AbortController()
    pending.current = controller
    setLoading(true)
    try {
      const needsCurriculum = !simulation.curriculum ||
        simulation.courses.some(course => course.originalSemester === undefined || course.credits === undefined)
      const [curriculum, grades] = await Promise.allSettled([
        needsCurriculum ? getActiveCurriculum(controller.signal) : Promise.resolve(null),
        getOfficialRecord(controller.signal),
      ])
      if (!controller.signal.aborted) {
        setEditing({
          simulation: curriculum.status === 'fulfilled' && curriculum.value
            ? restoreSimulationCurriculum(simulation, curriculum.value)
            : simulation,
          lockedCourses: grades.status === 'fulfilled' ? accreditedCourses(grades.value.notas) : null,
          failedAttempts: grades.status === 'fulfilled' ? grades.value.reprobaciones : null,
        })
      }
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  const commit = useCallback((simulation: Simulation) => {
    try {
      saveSimulation(scope, simulation)
      setSaved(loadSaved(scope))
      setError('')
      return true
    } catch {
      setError('No se pudo guardar la simulación. Revisa el espacio y los permisos de almacenamiento del navegador.')
      return false
    }
  }, [scope])

  function rename(id: string, name: string) {
    try {
      const latest = readSimulations(scope).simulations.find(item => item.id === id)
      if (latest) return commit({ ...latest, name })
    } catch {
      setError('No se pudo acceder a la simulación para renombrarla.')
      return false
    }
    setError('La simulación ya no está disponible.')
    setSaved(loadSaved(scope))
    return false
  }

  function remove(ids: readonly string[]) {
    try {
      deleteSimulations(scope, ids)
      setError('')
      return true
    } catch {
      setError('No se pudieron eliminar todas las simulaciones seleccionadas.')
      return false
    } finally {
      setSaved(loadSaved(scope))
    }
  }

  return <section className="simulations-page">
    <div className="simulations-heading">
      <div><h1>Ver simulaciones</h1><p>{career} · Código {detailContext.activeCode}</p></div>
      <Link to="/mi-carrera">Volver a Mi Carrera</Link>
    </div>
    {saved.error && <p role="alert">{saved.error}</p>}
    {error && <p role="alert">{error}</p>}
    {editing ? <SimulationEditor key={editing.simulation.id} simulation={editing.simulation} detailContext={detailContext}
      initialTrajectory={editing.trajectory} scope={scope}
      lockedCourses={editing.lockedCourses} failedAttempts={editing.failedAttempts} onSave={commit}
      onClose={() => { setEditing(null); setError('') }} />
      : <SimulationGallery simulations={saved.simulations} available={saved.available} loading={loading}
        onCreate={() => void startSimulation()} onOpen={simulation => void openSimulation(simulation)}
        onRename={rename} onDelete={remove} />}
  </section>
}

export function SimulationsPage() {
  const account = useAccess()?.usuario
  const context = useAcademicContext()
  if (!account || !context) return <p>No hay una carrera académica activa.</p>

  const scope = simulationScope(account.id, context)
  return <SimulationWorkspace key={scope} scope={scope} career={context.carrera}
    detailContext={{ userId: account.id, activeCode: context.codigo }} />
}
