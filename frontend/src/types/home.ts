import { z } from 'zod'

const named = z.object({ id: z.int(), nombre: z.string() })
const evaluation = z.object({
  id: z.int(), materia: z.string(), parcial: z.int(), fecha: z.iso.date(), dias: z.int().nonnegative(),
})

export const homeSummarySchema = z.object({
  contexto: z.object({ codigo: z.string(), carrera: named, malla: named.extend({ version: z.int() }) }),
  periodo: named.extend({ etiqueta: z.string(), inicio: z.iso.date(), fin: z.iso.date() }).nullable(),
  materias: z.array(named.extend({ materia_id: z.int(), codigo: z.string(), creditos: z.int(), area: named })),
  promedio: z.object({ promedio: z.number().nullable(), creditos: z.int(), materias: z.int() }),
  progreso: z.object({
    acreditadas: z.int(), total_materias: z.int(), pendientes_malla: z.int(), porcentaje: z.number().nullable(),
  }),
  evaluaciones: z.array(evaluation),
  recordatorios: z.array(evaluation),
  publicaciones: z.array(z.object({
    id: z.int(), materia: named.extend({ area: z.string() }), titulo: z.string().nullable(),
    autor: z.string(), contenido: z.string(), fecha: z.iso.datetime({ offset: true }),
  })).max(3),
})

export type HomeSummary = z.infer<typeof homeSummarySchema>
