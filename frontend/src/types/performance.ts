export interface SemesterPerformance {
  numero: number
  periodo: string
  /** Etiqueta corta del periodo: '2025-I', '2025-II'. */
  etiqueta: string
  promedio: number | null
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
