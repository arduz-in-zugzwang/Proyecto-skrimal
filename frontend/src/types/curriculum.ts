import { z } from 'zod'

export interface CurriculumArea {
  id: number
  nombre: string
}

export interface CurriculumCourse {
  /** Identificador de la relación materia_malla; es único dentro del catálogo. */
  id: number
  materia_id: number
  codigo: string
  nombre: string
  creditos: number
  area: CurriculumArea
  estado_resumen?: {
    valor: 'cursado' | 'aprobado' | 'reprobado' | 'retirado' | 'convalidado' | 'suficiencia'
    origen: 'ultimo_intento_cronologico'
    inscripcion_id: number
  } | null
  ubicacion?: 'real' | 'recomendada' | 'propuesta'
  periodos_cursados?: string[]
}

export interface CurriculumSemester {
  id: number
  numero: number
  etiqueta?: string
  materias: CurriculumCourse[]
}

export interface CurriculumPrerequisite {
  id: number
  materia_predecesora_id: number
  materia_dependiente_id: number
}

export interface ActiveCurriculum {
  personalizada?: boolean
  referencia_inicio?: string
  carrera: { id: number; nombre: string }
  malla: { id: number; nombre: string; version: number; pdf: string | null }
  semestres: CurriculumSemester[]
  prerrequisitos: CurriculumPrerequisite[]
}

const referenceSchema = z.object({ id: z.int(), codigo: z.string(), nombre: z.string() })
const statusSchema = z.enum(['cursado', 'aprobado', 'reprobado', 'retirado', 'convalidado', 'suficiencia'])
const partialsSchema = z.object({
  parcial_1: z.int().nullable(),
  parcial_2: z.int().nullable(),
  examen_final: z.int().nullable(),
})

export const courseDetailSchema = referenceSchema.extend({
  materia_id: z.int(),
  descripcion: z.string().nullable(),
  semestre_original: z.int(),
  creditos: z.int(),
  prerrequisitos: z.array(referenceSchema),
  sucesoras: z.array(referenceSchema),
  estado_resumen: z.object({
    valor: statusSchema, origen: z.literal('ultimo_intento_cronologico'), inscripcion_id: z.int(),
  }).nullable(),
  intentos: z.array(z.object({
    id: z.int(),
    numero: z.int(),
    periodo: z.object({ id: z.int(), nombre: z.string(), inicio: z.iso.date(), fin: z.iso.date() }),
    estado_registrado: statusSchema,
    calificacion: z.object({
      notas: partialsSchema.extend({ final: z.int().nullable() }),
      faltas: partialsSchema.extend({ total: z.int().nonnegative().nullable() }),
    }).nullable(),
  })),
})

export type CourseDetail = z.infer<typeof courseDetailSchema>
