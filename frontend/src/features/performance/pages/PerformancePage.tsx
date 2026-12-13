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
import { readSimulations, simulationScope, type OfficialGrades, type Simulation } from '../../simulations/simulationStorage'
import { ProgressChart, type ChartLine } from '../components/ProgressChart'
import { formatAverage, formatPeriod, hasAcademicChanges, officialProgress, ordinal, projectedProgress } from '../utils/performance'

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
    <h4>{title}</h4>
    <p>{formatAverage(value)}</p>
    {semester && <small className="performance-period">{semester.periodos.map(formatPeriod).join(' + ')}</small>}
    {missing > 0 && <small>Pendiente: {missing === 1 ? 'falta 1 nota final' : `faltan ${missing} notas finales`}</small>}
  </article>
}

function TrajectoryChart({ scope, curriculumId, data }: { scope: string; curriculumId: number; data: Performance }) {
  const [simulations, setSimulations] = useState<Simulation[]>(() => scope ? loadSimulations(scope) : [])
  const grades = useQuery({
    queryKey: ['active-grades', scope, curriculumId],
    queryFn: ({ signal }) => authenticatedGet<OfficialGrades>(endpoints.activeGrades, signal),
    enabled: Boolean(scope) && simulations.length > 0,
    refetchOnWindowFocus: 'always',
  })

  useEffect(() => {
    if (!scope) return
    function refresh(event: StorageEvent) {
      if (event.key === null || event.key.startsWith(scope)) setSimulations(loadSimulations(scope))
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [scope])

  const lines: ChartLine[] = [
    { id: 'official', name: 'Avance oficial', points: officialProgress(data), official: true },
    ...simulations.map(simulation => ({
      id: simulation.id, name: simulation.name, points: projectedProgress(simulation),
      changed: grades.isSuccess && hasAcademicChanges(simulation, grades.data),
    })),
  ]
  const { acreditadas, total_materias, pendientes_malla, porcentaje } = data.progreso
  return <>
    <ProgressChart lines={lines} total={total_materias} />
    <p className="performance-progress-summary">
      {acreditadas}/{total_materias} acreditadas · {pendientes_malla} {pendientes_malla === 1 ? 'pendiente' : 'pendientes'} · {porcentaje === null ? 'Avance sin porcentaje' : `${porcentaje.toLocaleString('es-BO')} % de avance`}
    </p>
  </>
}

export function PerformancePage() {
  const account = useAccess()?.usuario
  const context = useAcademicContext()
  const scope = account && context ? simulationScope(account.id, context) : ''

  // Resultados oficiales; se vuelven a pedir al regresar a la pestaña (por ejemplo, después de sincronizar).
  const performance = useQuery({
    queryKey: ['performance', scope, context?.id_malla],
    queryFn: ({ signal }) => authenticatedGet<Performance>(endpoints.performance, signal),
    enabled: Boolean(scope),
    refetchOnWindowFocus: 'always',
  })

  if (!context) return <p className="performance-status">No se encontró una carrera académica activa.</p>
  const error = performance.error
  const data = performance.data
  const hasRecords = Boolean(data && (data.semestres.length || data.actual))

  return <section className="performance-page">
    <header className="performance-header">
      <Link to="/mi-carrera" className="performance-back" aria-label="Volver a Mi carrera">←</Link>
      <h2>Mi Trayectoria</h2>
    </header>

    {performance.isPending && !error && <p className="performance-status" role="status">Calculando tu trayectoria…</p>}
    {error && <div className="performance-status" role="alert">
      <p>{readableError(error)}</p>
      <button type="button" onClick={() => void performance.refetch()}>Reintentar</button>
    </div>}
    {data && !hasRecords && <p className="performance-status">Todavía no tienes notas sincronizadas. Importa tus notas de UPBnet con la extensión.</p>}

    {data && <div className="performance-layout">
      <section className="performance-chart-box" aria-label="Trayectoria académica">
        <TrajectoryChart key={scope} scope={scope} curriculumId={context.id_malla} data={data} />
      </section>
      {hasRecords && <section className="performance-results" aria-labelledby="performance-results-title">
        <h3 id="performance-results-title">Rendimiento académico</h3>
        <div className="performance-averages">
          {data.actual && <Stat title="Promedio actual" value={data.actual.promedio} semester={data.actual} />}
          <Stat title="Promedio acumulado" value={data.acumulado.promedio} />
        </div>
        <details className="performance-history">
          <summary>Historial de promedios</summary>
          {data.semestres.length === 0 && <p>Todavía no hay períodos anteriores.</p>}
          {data.semestres.map(semester =>
            <Stat key={semester.numero} title={`Promedio de ${ordinal(semester.numero)} semestre`} value={semester.promedio}
                  semester={semester} />)}
        </details>
      </section>}
    </div>}
  </section>
}
