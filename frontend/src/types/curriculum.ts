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
}

export interface CurriculumSemester {
  id: number
  numero: number
  materias: CurriculumCourse[]
}

export interface CurriculumPrerequisite {
  id: number
  materia_predecesora_id: number
  materia_dependiente_id: number
}

export interface ActiveCurriculum {
  carrera: { id: number; nombre: string }
  malla: { id: number; nombre: string; version: number; pdf: string | null }
  semestres: CurriculumSemester[]
  prerrequisitos: CurriculumPrerequisite[]
}
