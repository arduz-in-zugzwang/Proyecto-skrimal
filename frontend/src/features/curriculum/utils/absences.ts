/**
 * Límite de inasistencias según el Reglamento Estudiantil de la UPB: una falta por crédito de la materia.
 * Es la misma regla que backend/apps/academics/absence_rules.py. Solo informa: no cambia notas ni estados.
 */
export type AbsenceStatus = 'normal' | 'proximo' | 'alcanzado' | 'superado'

export function absenceLimit(credits: number): number | null {
  return credits > 0 ? credits : null
}

export function absenceStatus(total: number | null, limit: number | null): AbsenceStatus | null {
  if (total === null || limit === null) return null
  if (total > limit) return 'superado'
  if (total === limit) return 'alcanzado'
  if (total > 0 && total === limit - 1) return 'proximo'
  return 'normal'
}

export function absenceMessage(status: AbsenceStatus, total: number, limit: number) {
  switch (status) {
    case 'proximo': return 'Te queda 1 falta antes del límite.'
    case 'alcanzado': return 'Llegaste al límite. Una falta más lo supera.'
    case 'superado': return `Superaste el límite por ${total - limit}. Según el Reglamento Estudiantil, puedes perder el derecho al examen final.`
    default: return `Te quedan ${limit - total} faltas antes del límite.`
  }
}
