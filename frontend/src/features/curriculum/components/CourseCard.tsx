import type { CSSProperties, DragEventHandler, RefCallback } from 'react'
import type { CurriculumCourse } from '../../../types/curriculum'
import { getAreaColor } from '../utils/areaColors'

export type BoardCourse = Pick<CurriculumCourse, 'id' | 'nombre' | 'codigo'> & {
  estado_resumen?: CurriculumCourse['estado_resumen']
  ubicacion?: CurriculumCourse['ubicacion']
  periodos_cursados?: string[]
  movedFrom?: string
  area: Pick<CurriculumCourse['area'], 'nombre'> & Partial<Pick<CurriculumCourse['area'], 'id'>>
}

interface CourseCardProps {
  course: BoardCourse
  selected: boolean
  onSelect: (courseId: number) => void
  registerElement: (courseId: number, element: HTMLButtonElement | null) => void
  onDragStart?: DragEventHandler<HTMLButtonElement>
  onDragEnd?: DragEventHandler<HTMLButtonElement>
}

export function CourseCard({ course, selected, onSelect, registerElement, onDragStart, onDragEnd }: CourseCardProps) {
  const setRef: RefCallback<HTMLButtonElement> = element => registerElement(course.id, element)
  const approved = course.estado_resumen?.valor === 'aprobado'
  return <button
    ref={setRef}
    type="button"
    className={`course-card${course.movedFrom ? ' course-card-moved' : ''}${approved ? ' is-approved' : ''}`}
    style={{ '--course-area-color': getAreaColor(course.area.nombre) } as CSSProperties}
    data-course-card={course.id}
    data-area-id={course.area.id}
    aria-pressed={selected}
    aria-label={`${course.nombre}, código ${course.codigo}. ${course.movedFrom ? `Desde ${course.movedFrom}. ` : ''}Seleccionar materia.`}
    title={`${course.nombre} · ${course.codigo}`}
    onClick={() => onSelect(course.id)}
    draggable={Boolean(onDragStart)}
    onDragStart={onDragStart}
    onDragEnd={onDragEnd}
  >
    <span className="course-card-name">{course.nombre}</span>
    <span className="course-card-code">{course.codigo}</span>
    {course.movedFrom && <span className="simulation-course-origin">Desde {course.movedFrom}</span>}
  </button>
}
