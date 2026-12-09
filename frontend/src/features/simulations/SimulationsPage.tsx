import './simulations.css'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { authenticatedGet } from '../../api/authenticated'
import { readableError } from '../../api/client'
import { endpoints } from '../../api/endpoints'
import { useAcademicContext } from '../../stores/academicContextStore'
import { useAccess } from '../../stores/authStore'
import { getActiveCurriculum } from '../curriculum/services/curriculumApi'
import { SimulationEditor } from './SimulationEditor'
import { SimulationGrid } from './SimulationGrid'
import { createSimulation, readSimulations, restoreSimulationCurriculum, saveSimulation, simulationScope, type OfficialGrades, type Simulation } from './simulationStorage'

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

function SimulationWorkspace({ scope, career, code }: { scope: string; career: string; code: string }) {
  const [saved, setSaved] = useState(() => loadSaved(scope))
  const [editing, setEditing] = useState<Simulation | null>(null)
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
      const [curriculum, grades] = await Promise.all([
        getActiveCurriculum(controller.signal),
        authenticatedGet<OfficialGrades>(endpoints.activeGrades, controller.signal),
      ])
      if (!curriculum.semestres.some(semester => semester.materias.length)) {
        setError('La malla de esta carrera todavía no tiene materias cargadas.')
        return
      }
      if (!controller.signal.aborted) setEditing(createSimulation(curriculum, grades))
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
    if (simulation.curriculum && simulation.courses.every(course => course.originalSemester !== undefined)) {
      setEditing(simulation)
      return
    }

    const controller = new AbortController()
    pending.current = controller
    setLoading(true)
    try {
      const curriculum = await getActiveCurriculum(controller.signal)
      if (!controller.signal.aborted) setEditing(restoreSimulationCurriculum(simulation, curriculum))
    } catch {
      if (!controller.signal.aborted) setEditing(simulation)
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  function commit(simulation: Simulation) {
    try {
      saveSimulation(scope, simulation)
      setSaved(loadSaved(scope))
      setEditing(null)
      setError('')
    } catch {
      setError('No se pudo guardar la simulación. Revisa el espacio y los permisos de almacenamiento del navegador.')
    }
  }

  return <section className="simulations-page">
    <div className="simulations-heading">
      <div><h1>Ver simulaciones</h1><p>{career} · Código {code}</p></div>
      <Link to="/mi-carrera">Volver a Mi Carrera</Link>
    </div>
    {saved.error && <p role="alert">{saved.error}</p>}
    {error && <p role="alert">{error}</p>}
    {editing ? <SimulationEditor key={editing.id} simulation={editing} onSave={commit}
      onClose={() => { setEditing(null); setError('') }} /> : <>
      {saved.available && !saved.simulations.length && <p>Todavía no tienes simulaciones guardadas.</p>}
      <div className="simulation-gallery">
        {saved.simulations.map(simulation => <button type="button" className="simulation-tile" key={simulation.id} disabled={loading}
          onClick={() => void openSimulation(simulation)}>
          <strong>{simulation.name}</strong>
          <SimulationGrid simulation={simulation} />
        </button>)}
        <button type="button" className="simulation-tile simulation-create" disabled={loading || !saved.available}
          onClick={() => void startSimulation()}>
          <span aria-hidden="true">+</span>
          <strong>{loading ? 'Cargando malla y notas…' : 'Nueva simulación'}</strong>
        </button>
      </div>
    </>}
  </section>
}

export function SimulationsPage() {
  const account = useAccess()?.usuario
  const context = useAcademicContext()
  if (!account || !context) return <p>No hay una carrera académica activa.</p>

  const scope = simulationScope(account.id, context)
  return <SimulationWorkspace key={scope} scope={scope} career={context.carrera} code={context.codigo} />
}
