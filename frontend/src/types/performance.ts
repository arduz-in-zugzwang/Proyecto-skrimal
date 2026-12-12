export interface SemesterPerformance {
  numero: number
  periodo: string
  /** Etiqueta corta del periodo: '2025-I', '2025-II'. */
  etiqueta: string
  /** PB-19: periodos de este semestre en orden ('SEGUNDO2025', 'VERANO2026'). */
  periodos: string[]
  /** null mientras falte alguna nota final del periodo (PB-19). */
  promedio: number | null
  /** Materias del periodo que todavía no tienen nota final. */
  pendientes: number
  creditos: number
  materias: number
  en_curso: boolean
  aprobadas_acumuladas: number
}

export interface Performance {
  semestres: SemesterPerformance[]
  actual: SemesterPerformance | null
  acumulado: { promedio: number | null; creditos: number; materias: number }
}
