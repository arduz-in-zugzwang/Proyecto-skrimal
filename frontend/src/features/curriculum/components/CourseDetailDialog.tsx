import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ApiError, readableError } from '../../../api/client'
import type { CourseDetail } from '../../../types/curriculum'
import { getCourseDetail } from '../services/curriculumApi'
import { getAreaColor } from '../utils/areaColors'
import type { BoardCourse } from './CourseCard'
import { getGradeScenario } from '../services/curriculumApi'
import { CourseDates } from './CourseDates'
import { absenceLimit, absenceMessage, absenceStatus } from '../utils/absences'

const partials = ['parcial_1', 'parcial_2', 'examen_final'] as const

function recordedValue(value: number | null) {
  return value ?? <><span aria-hidden="true">—</span><span className="sr-only">Sin dato</span></>
}

function AttemptGrades({ attempt, readOnly }: { attempt: CourseDetail['intentos'][number]; readOnly?: boolean }) {
  const grade = attempt.calificacion
  const grades = partials.map(key => grade?.notas[key] ?? null)
  const [mode, setMode] = useState<'minimum' | 'maximum' | null>(null)
  const [scenario, setScenario] = useState<Awaited<ReturnType<typeof getGradeScenario>> | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [showDates, setShowDates] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  async function simulate(nextMode: 'minimum' | 'maximum') {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setLoading(true)
    setError('')
    setScenario(null)
    setMode(nextMode)
    try {
      const result = await getGradeScenario(attempt.id, nextMode, controller.signal)
      if (!controller.signal.aborted) setScenario(result)
    } catch (err) {
      if (!controller.signal.aborted) setError(readableError(err))
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }
  if (showDates) return <CourseDates attemptId={attempt.id} onBack={() => setShowDates(false)} />
  return <>
    {scenario && <div className="simulated-mark" role="status">
      <span>Promedio final simulado: </span><strong>{scenario.average}</strong>
    </div>}
    {grade || scenario ? <table aria-label="Notas e inasistencias del intento">
      <thead><tr><th scope="col">Evaluación</th><th scope="col">Parcial 1</th>
        <th scope="col">Parcial 2</th><th scope="col">Parcial 3</th></tr></thead>
      <tbody>
        <tr><th scope="row">Notas</th>{partials.map((key, index) => <td key={key}>
          {grades[index] === null && scenario
            ? <span className="simulated-grade"><strong>{scenario.values[index]}</strong><small>Simulado</small></span>
            : recordedValue(grades[index])}
        </td>)}</tr>
        <tr><th scope="row">Faltas</th>{partials.map(key => <td key={key}>{recordedValue(grade?.faltas[key] ?? null)}</td>)}</tr>
      </tbody>
    </table> : <p>No hay calificaciones registradas para este intento.</p>}
    {!readOnly && grades.includes(null) && <div className="quick-grade-simulation">
    <div className="quick-grade-actions">
      <button type="button" disabled={loading} aria-pressed={mode === 'minimum'} onClick={() => void simulate('minimum')}>Simular nota mínima final</button>
      <button type="button" disabled={loading || attempt.estado_registrado !== 'cursado' || grade?.notas.final != null}
        onClick={() => setShowDates(true)}>Ingresar fechas</button>
      <button type="button" disabled={loading} aria-pressed={mode === 'maximum'} onClick={() => void simulate('maximum')}>Simular nota máxima final</button>
    </div>
    {loading && <p role="status">Calculando escenario…</p>}
    {error && <p role="alert">{error}</p>}
    {scenario && <div className="quick-grade-result" role="status">
      <strong>{mode === 'minimum' ? 'Escenario mínimo para aprobar' : 'Escenario máximo posible'}</strong>
      <p>{mode === 'minimum' && !scenario.possible
        ? 'No es posible alcanzar 60, incluso con 100 en los parciales pendientes.'
        : mode === 'minimum' ? 'Vamos que aun puedes salvarla.'
        : 'Tu puedes sacarte esos 100. Fuerza leona.'}</p>
      <p className="simulation-legend">Azul = simulación</p>
    </div>}
    <p className="quick-grade-note">Esto es una consulta rápida; no se guarda y se descarta al cerrar. Para guardar este escenario realiza una <Link className="quick-grade-simulations-link" to="/mi-carrera/simulaciones">simulación</Link>.</p>
    </div>}
  </>
}

/** Límite de faltas de la materia (una por crédito) y aviso si te acercas o lo pasas. Solo informa. */
function AbsenceLimit({ credits, total }: { credits: number; total: number | null }) {
  const limit = absenceLimit(credits)
  const status = absenceStatus(total, limit)
  if (limit === null) return null
  return <p className={`absence-limit is-${status ?? 'sin-dato'}`} role={status && status !== 'normal' ? 'status' : undefined}>
    <strong>Límite de faltas: {limit}</strong> <span>(una por crédito)</span>
    {status && total !== null && <> · {absenceMessage(status, total, limit)}</>}
  </p>
}

export function AcademicHistory({ attempts, renderGrades, readOnly, credits }: {
  attempts: CourseDetail['intentos']
  renderGrades?: (attempt: CourseDetail['intentos'][number] | undefined, isLatest: boolean) => ReactNode
  readOnly?: boolean
  /** Créditos de la materia, para mostrar el límite de faltas. */
  credits?: number
}) {
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const attempt = attempts.find(item => item.id === selectedId) ?? attempts[0]
  const grade = attempt?.calificacion

  return <section className="course-history" aria-label="Historial académico">
    <h3>Historial académico</h3>
    {!attempt ? <><p>Sin inscripciones registradas para esta materia.</p>{renderGrades?.(undefined, true)}</> : <>
      <div className="course-history-summary">
        <div>
          {attempts.length > 1 ? <label>Período académico
            <select value={attempt.id} onChange={event => setSelectedId(Number(event.target.value))}>
              {attempts.map(item => <option key={item.id} value={item.id}>
                {item.periodo.nombre} · Intento {item.numero}
              </option>)}
            </select>
          </label> : <strong>{attempt.periodo.nombre} · Intento {attempt.numero}</strong>}
          <p>Estado del intento · <span className="course-status-value">{attempt.estado_registrado}</span></p>
        </div>
        <div className="course-history-totals">
          {grade && <div className="official-mark">
            <span>Nota final oficial</span><strong>{recordedValue(grade.notas.final)}</strong>
          </div>}
          <div className="absence-total">
            <span>Faltas totales</span><strong>{recordedValue(grade?.faltas.total ?? null)}</strong>
          </div>
        </div>
      </div>
      {credits !== undefined && <AbsenceLimit credits={credits} total={grade?.faltas.total ?? null} />}
      {renderGrades ? renderGrades(attempt, attempt.id === attempts[0]?.id) : <AttemptGrades key={attempt.id} attempt={attempt} readOnly={readOnly} />}
    </>}
  </section>
}

function RelatedCourses({ title, courses, empty }: {
  title: string
  courses: CourseDetail['prerrequisitos']
  empty: string
}) {
  return <div><h4>{title}</h4>
    {courses.length ? <ul>{courses.map(course => <li key={course.id}>
      {course.nombre} <span className="related-course-code">({course.codigo})</span>
    </li>)}</ul> : <p>{empty}</p>}
  </div>
}

interface CourseDetailDialogProps {
  course: BoardCourse
  userId: number
  activeCode: string
  onClose: () => void
  readOnly?: boolean
  renderSimulation?: (detail: CourseDetail) => ReactNode
}

export function CourseDetailDialog({ course, userId, activeCode, onClose, renderSimulation, readOnly }: CourseDetailDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const query = useQuery({
    queryKey: ['curriculum-course-detail', userId, activeCode, course.id],
    queryFn: ({ signal }) => getCourseDetail(course.id, signal),
  })
  const detail = query.data

  useLayoutEffect(() => {
    const dialog = dialogRef.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return <dialog ref={dialogRef} className="course-detail" aria-labelledby={titleId}
    style={{ '--course-area-color': getAreaColor(course.area.nombre) } as CSSProperties}
    onClose={event => { if (!event.currentTarget.open) onClose() }}>
    <header className="course-detail-header">
      <div>
        <span className="course-detail-code">{detail?.codigo ?? course.codigo}</span>
        <h2 id={titleId}>{detail?.nombre ?? course.nombre}</h2>
      </div>
      <button type="button" className="course-detail-close" aria-label="Cerrar detalle de materia" autoFocus
        onClick={() => dialogRef.current?.close()}>×</button>
    </header>
    {detail && <div className="course-detail-meta">
      <span>{detail.creditos} {detail.creditos === 1 ? 'crédito' : 'créditos'}</span>
      <span>Semestre original {detail.semestre_original}</span>
      <span className="course-detail-status">{detail.estado_resumen
        ? <>Estado · <span className="course-status-value">{detail.estado_resumen.valor}</span></>
        : 'Sin historial registrado'}</span>
    </div>}
    {query.isPending && <p className="curriculum-status" role="status">Cargando detalle de la materia…</p>}
    {query.isError && <div className="curriculum-error" role="alert">
      <p>{query.error instanceof ApiError ? readableError(query.error) : 'No se pudo cargar el detalle de la materia.'}</p>
      <button type="button" onClick={() => void query.refetch()}>Reintentar</button>
    </div>}
    {detail && <>
      {renderSimulation ? renderSimulation(detail) : <AcademicHistory attempts={detail.intentos} readOnly={readOnly} credits={detail.creditos} />}
      <section className="course-information">
        <h3>Información de la materia</h3>
        <p>{detail.descripcion?.trim() || 'Descripción no disponible.'}</p>
        <div className="course-relations">
          <RelatedCourses title="Prerrequisitos" courses={detail.prerrequisitos} empty="Sin prerrequisitos." />
          <RelatedCourses title="Materias sucesoras" courses={detail.sucesoras} empty="Sin materias sucesoras." />
        </div>
      </section>
    </>}
  </dialog>
}
