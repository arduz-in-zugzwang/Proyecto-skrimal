import { authenticatedGet } from '../../../api/authenticated'
import { endpoints } from '../../../api/endpoints'
import type { ActiveCurriculum } from '../../../types/curriculum'

export function getActiveCurriculum(signal: AbortSignal) {
  return authenticatedGet<ActiveCurriculum>(endpoints.curriculum, signal)
}
