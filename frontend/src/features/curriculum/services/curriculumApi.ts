import { authenticatedGet } from '../../../api/authenticated'
import { endpoints } from '../../../api/endpoints'
import { courseDetailSchema, type ActiveCurriculum } from '../../../types/curriculum'
import { z } from 'zod'

const scenarioSchema = z.object({
  values: z.array(z.int().min(0).max(100)).length(3),
  average: z.int().min(0).max(100),
  possible: z.boolean(),
})

export async function getGradeScenario(attemptId: number, mode: 'minimum' | 'maximum', signal: AbortSignal) {
  const result = await authenticatedGet<unknown>(
    `/academic-records/enrollments/${attemptId}/grade-scenario/?mode=${mode}`, signal,
  )
  return scenarioSchema.parse(result)
}

export function getActiveCurriculum(signal: AbortSignal) {
  return authenticatedGet<ActiveCurriculum>(endpoints.curriculum, signal)
}

export function getPersonalCurriculum(signal: AbortSignal) {
  return authenticatedGet<ActiveCurriculum>(endpoints.curriculum + '?personal=1', signal)
}

export async function getCourseDetail(nodeId: number, signal: AbortSignal) {
  const result = await authenticatedGet<unknown>(endpoints.curriculumCourse(nodeId), signal)
  const detail = courseDetailSchema.parse(result)
  if (detail.id !== nodeId) throw new Error('El detalle recibido corresponde a otra materia.')
  return detail
}
