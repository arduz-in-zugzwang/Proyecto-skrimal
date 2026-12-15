import type { AcademicContext } from '../../src/types/academic'
import type { HomeSummary } from '../../src/types/home'

export function emptyHome(context: AcademicContext): HomeSummary {
  return {
    contexto: { codigo: context.codigo, carrera: { id: 1, nombre: context.carrera },
      malla: { id: context.id_malla, nombre: context.malla, version: 1 } },
    periodo: null, materias: [], evaluaciones: [], recordatorios: [], publicaciones: [],
    promedio: { promedio: null, creditos: 0, materias: 0 },
    progreso: { acreditadas: 0, total_materias: 0, pendientes_malla: 0, porcentaje: null },
  }
}
