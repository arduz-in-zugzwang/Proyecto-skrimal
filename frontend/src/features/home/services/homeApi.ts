import { authenticatedGet } from '../../../api/authenticated'
import { endpoints } from '../../../api/endpoints'
import { homeSummarySchema } from '../../../types/home'

export async function getHomeSummary(signal: AbortSignal) {
  return homeSummarySchema.parse(await authenticatedGet<unknown>(endpoints.homeSummary, signal))
}
