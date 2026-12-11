import { authenticatedGet } from '../../../api/authenticated'
import { endpoints } from '../../../api/endpoints'
import { courseDetailSchema, type ActiveCurriculum } from '../../../types/curriculum'

export function getActiveCurriculum(signal: AbortSignal) {
  return authenticatedGet<ActiveCurriculum>(endpoints.curriculum, signal)
}

export async function getCourseDetail(nodeId: number, signal: AbortSignal) {
  const result = await authenticatedGet<unknown>(endpoints.curriculumCourse(nodeId), signal)
  const detail = courseDetailSchema.parse(result)
  if (detail.id !== nodeId) throw new Error('El detalle recibido corresponde a otra materia.')
  return detail
}
