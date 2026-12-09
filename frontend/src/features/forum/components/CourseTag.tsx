import { getAreaColor } from '../../curriculum/utils/areaColors'
import type { ForumCourse } from '../../../types/forum'

/** Etiqueta de la materia, con el color de su área (el mismo de Mi Carrera). */
export function CourseTag({ course }: { course: ForumCourse }) {
  return <span className="forum-course-tag" style={{ background: getAreaColor(course.area) }}>{course.nombre}</span>
}
