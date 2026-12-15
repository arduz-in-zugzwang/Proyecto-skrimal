import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { readableError } from '../../../api/client'
import { useAcademicContext } from '../../../stores/academicContextStore'
import { useAccess } from '../../../stores/authStore'
import type { HomeSummary } from '../../../types/home'
import { CourseDetailDialog } from '../../curriculum/components/CourseDetailDialog'
import { getAreaColor } from '../../curriculum/utils/areaColors'
import { ForumPostCard } from '../../forum/components/ForumPostCard'
import { formatAverage } from '../../performance/utils/performance'
import { getHomeSummary } from '../services/homeApi'
import './homePage.css'

const dateFormat = new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'short', timeZone: 'UTC' })

function Evaluations({ items, empty }: { items: HomeSummary['evaluaciones']; empty: string }) {
  if (!items.length) return <p className="home-empty">{empty}</p>
  return <ul className="home-events">{items.map(item => <li key={item.id}>
    <span><strong>{item.materia}</strong><small>Parcial {item.parcial}</small></span>
    <time dateTime={item.fecha}>{dateFormat.format(new Date(item.fecha))}</time>
  </li>)}</ul>
}

function Summary({ userId, code, curriculum }: { userId: number; code: string; curriculum: number }) {
  const [selected, setSelected] = useState<number | null>(null)
  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ['home-summary', userId, code, curriculum],
    queryFn: ({ signal }) => getHomeSummary(signal),
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  })
  useEffect(() => {
    // Dos ventanas pueden seguir visibles al volver de la sincronización.
    const refresh = () => { if (document.visibilityState === 'visible') void refetch({ cancelRefetch: false }) }
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refetch])

  if (isPending) return <p className="home-status" role="status">Cargando tu resumen académico…</p>
  if (isError || !data) return <div className="home-status" role="alert">
    <p>{readableError(error)}</p><button onClick={() => void refetch()}>Reintentar</button>
  </div>

  const course = data.materias.find(item => item.id === selected)
  return <div className="home-grid">
    <section className="home-subjects">
      <h2>Materias actuales {data.periodo && <span>{data.periodo.etiqueta}</span>}</h2>
      {data.materias.length ? <div className="home-tiles">{data.materias.map(item =>
        <button key={item.id} style={{ backgroundColor: getAreaColor(item.area.nombre) }}
          aria-haspopup="dialog" onClick={() => setSelected(item.id)}>
          <small>{item.codigo}</small><strong>{item.nombre}</strong>
        </button>)}</div> : <p className="home-empty">{data.periodo
          ? 'No tienes materias en curso en este período.' : 'No hay un período académico vigente.'}</p>}
    </section>
    <section className="home-results">
      <h2>Rendimiento académico</h2>
      <dl className="home-metrics">
        <div><dt>Promedio acumulado</dt><dd>{formatAverage(data.promedio.promedio)}</dd>
          <small>{data.promedio.promedio === null ? 'Sin notas oficiales de períodos concluidos' : 'Períodos concluidos'}</small></div>
        <div><dt>Avance de carrera</dt><dd>{data.progreso.acreditadas} <span>de</span> {data.progreso.total_materias}</dd>
          <small>Materias acreditadas</small></div>
      </dl>
    </section>
    <section className="home-posts">
      <h2>Lo último sobre mis materias</h2>
      <div className="home-feed">{data.publicaciones.length
        ? data.publicaciones.map(post => <ForumPostCard key={post.id} post={post} />)
        : <p className="home-empty">Todavía no hay publicaciones de tus materias actuales.</p>}</div>
    </section>
    <section className="home-upcoming"><h2>Próximas evaluaciones</h2>
      <Evaluations items={data.evaluaciones} empty="No tienes evaluaciones próximas registradas." /></section>
    <section className="home-reminders"><h2>Recordatorios de mañana</h2>
      <Evaluations items={data.recordatorios} empty="No tienes evaluaciones para mañana." /></section>
    {course && <CourseDetailDialog course={course} userId={userId} activeCode={code}
      onClose={() => { setSelected(null); void refetch() }} />}
  </div>
}

export function HomePage() {
  const context = useAcademicContext()
  const userId = useAccess()?.usuario.id
  return <div className="home-page">
    <header className="home-header">
      <h1>Inicio</h1>
      {context && <p><span title={context.carrera}>{context.carrera}</span> · {context.codigo}</p>}
    </header>
    {context && userId != null
      ? <Summary key={JSON.stringify([userId, context.codigo, context.id_malla])}
          userId={userId} code={context.codigo} curriculum={context.id_malla} />
      : <p className="home-status">No se encontró una carrera académica activa.</p>}
  </div>
}
