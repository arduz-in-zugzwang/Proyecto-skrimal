import type { CSSProperties, RefCallback } from 'react'
import type { CurriculumCourse } from '../../../types/curriculum'
import { getAreaColor } from '../utils/areaColors'

export type BoardCourse = Pick<CurriculumCourse, 'id' | 'nombre' | 'codigo'> & {
  area: Pick<CurriculumCourse['area'], 'nombre'> & Partial<Pick<CurriculumCourse['area'], 'id'>>
}

interface CourseCardProps {
  course: BoardCourse
  selected: boolean
  onSelect: (courseId: number) => void
  registerElement: (courseId: number, element: HTMLButtonElement | null) => void
}

export function CourseCard({ course, selected, onSelect, registerElement }: CourseCardProps) {
  const setRef: RefCallback<HTMLButtonElement> = element => registerElement(course.id, element)
  return <button
    ref={setRef}
    type="button"
    className="course-card"
    style={{ '--course-area-color': getAreaColor(course.area.nombre) } as CSSProperties}
    data-course-card={course.id}
    data-area-id={course.area.id}
    aria-pressed={selected}
    aria-label={`${course.nombre}, código ${course.codigo}. Seleccionar materia.`}
    title={`${course.nombre} · ${course.codigo}`}
    onClick={() => onSelect(course.id)}
  >
    <span className="course-card-name">{course.nombre}</span>
    <span className="course-card-code">{course.codigo}</span>
  </button>
}
