import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ApiError, readableError } from '../../../api/client'
import type { CourseDetail } from '../../../types/curriculum'
import { getCourseDetail } from '../services/curriculumApi'
import { getAreaColor } from '../utils/areaColors'
import type { BoardCourse } from './CourseCard'

const partials = ['parcial_1', 'parcial_2', 'examen_final'] as const

function recordedValue(value: number | null) {
  return value ?? <><span aria-hidden="true">—</span><span className="sr-only">Sin dato</span></>
}

function AcademicHistory({ attempts }: { attempts: CourseDetail['intentos'] }) {
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const attempt = attempts.find(item => item.id === selectedId) ?? attempts[0]
  const grade = attempt?.calificacion

  return <section className="course-history" aria-label="Historial académico">
    <h3>Historial académico</h3>
    {!attempt ? <p>Sin inscripciones registradas para esta materia.</p> : <>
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
        {grade && <div className="official-mark">
          <span>Nota final oficial</span><strong>{recordedValue(grade.notas.final)}</strong>
        </div>}
      </div>
      {grade ? <table aria-label="Notas e inasistencias del intento">
        <thead><tr><th scope="col">Evaluación</th><th scope="col">Parcial 1</th>
          <th scope="col">Parcial 2</th><th scope="col">Parcial 3</th></tr></thead>
        <tbody>
          <tr><th scope="row">Notas</th>{partials.map(key => <td key={key}>{recordedValue(grade.notas[key])}</td>)}</tr>
          <tr><th scope="row">Faltas</th>{partials.map(key => <td key={key}>{recordedValue(grade.faltas[key])}</td>)}</tr>
        </tbody>
      </table> : <p>No hay calificaciones registradas para este intento.</p>}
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
}

export function CourseDetailDialog({ course, userId, activeCode, onClose }: CourseDetailDialogProps) {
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
      <AcademicHistory attempts={detail.intentos} />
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
