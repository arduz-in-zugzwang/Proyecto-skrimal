import '../styles/performance.css'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { authenticatedGet } from '../../../api/authenticated'
import { readableError } from '../../../api/client'
import { endpoints } from '../../../api/endpoints'
import { useAcademicContext } from '../../../stores/academicContextStore'
import { useAccess } from '../../../stores/authStore'
import type { Performance, SemesterPerformance } from '../../../types/performance'
import { accreditedCourses, readSimulations, simulationScope, type OfficialGrades, type Simulation } from '../../simulations/simulationStorage'
import { ProgressChart, type ChartLine } from '../components/ProgressChart'
import { formatAverage, officialProgress, ordinal, projectedProgress } from '../utils/performance'

function loadSimulations(scope: string): Simulation[] {
  try {
    return readSimulations(scope).simulations
  } catch {
    return []
  }
}

function Stat({ title, value, semester }: { title: string; value: number | null; semester?: SemesterPerformance }) {
  const missing = semester?.pendientes ?? 0
  return <article className="performance-stat">
    <h3>{title}</h3>
    <p>
      {formatAverage(value)}
      {missing > 0 && <small>Pendiente: {missing === 1 ? 'falta 1 nota final' : `faltan ${missing} notas finales`}</small>}
      {semester && <small className="performance-period">{semester.periodos.join(' + ')}</small>}
    </p>
  </article>
}

export function PerformancePage() {
  const account = useAccess()?.usuario
  const context = useAcademicContext()
  const scope = account && context ? simulationScope(account.id, context) : ''
  const [simulations, setSimulations] = useState<Simulation[]>(() => scope ? loadSimulations(scope) : [])

  // Resultados oficiales; se vuelven a pedir al regresar a la pestaña (por ejemplo, después de sincronizar).
  const performance = useQuery({
    queryKey: ['performance', context?.codigo],
    queryFn: ({ signal }) => authenticatedGet<Performance>(endpoints.performance, signal),
    enabled: Boolean(context),
    refetchOnWindowFocus: 'always',
  })
  const grades = useQuery({
    queryKey: ['active-grades', context?.codigo],
    queryFn: ({ signal }) => authenticatedGet<OfficialGrades>(endpoints.activeGrades, signal),
    enabled: Boolean(context),
    refetchOnWindowFocus: 'always',
  })

  useEffect(() => {
    if (!scope) return
    setSimulations(loadSimulations(scope))
    function refresh(event: StorageEvent) {
      if (event.key === null || event.key.startsWith(scope)) setSimulations(loadSimulations(scope))
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [scope])

  if (!context) return <p className="performance-status">No se encontró una carrera académica activa.</p>
  const error = performance.error ?? grades.error
  const data = performance.data
  const hasRecords = Boolean(data && (data.semestres.length || data.actual))

  const lines: ChartLine[] = []
  if (data && grades.data) {
    lines.push({ name: 'Avance oficial', points: officialProgress(data), official: true })
    const approved = accreditedCourses(grades.data)
    for (const simulation of simulations) {
      const points = projectedProgress(data, simulation, approved)
      if (points.length) lines.push({ name: simulation.name, points })
    }
  }

  return <section className="performance-page">
    <header className="performance-header">
      <Link to="/mi-carrera" className="performance-back" aria-label="Volver a Mi carrera">←</Link>
      <h2>Mi Trayectoria</h2>
    </header>

    {(performance.isPending || grades.isPending) && !error && <p className="performance-status" role="status">Calculando tu trayectoria…</p>}
    {error && <div className="performance-status" role="alert">
      <p>{readableError(error)}</p>
      <button type="button" onClick={() => { void performance.refetch(); void grades.refetch() }}>Reintentar</button>
    </div>}
    {data && !hasRecords && <p className="performance-status">Todavía no tienes notas sincronizadas. Importa tus notas de UPBnet con la extensión.</p>}

    {data && hasRecords && <div className="performance-layout">
      <div className="performance-chart-box">
        {lines.length > 0 && <ProgressChart lines={lines} />}
      </div>
      <aside className="performance-side">
        {data.actual && <Stat title={`Promedio semestre actual(${ordinal(data.actual.numero)})`} value={data.actual.promedio} semester={data.actual} />}
        <Stat title="Promedio de todos los semestres acumulados" value={data.acumulado.promedio} />
      </aside>
      <div className="performance-semesters">
        {data.semestres.map(semester =>
          <Stat key={semester.numero} title={`Promedio de ${ordinal(semester.numero)} semestre`} value={semester.promedio}
                semester={semester} />)}
      </div>
    </div>}
  </section>
}
