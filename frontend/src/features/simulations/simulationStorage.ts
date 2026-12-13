import { z } from 'zod'
import type { AcademicContext } from '../../types/academic'
import type { ActiveCurriculum } from '../../types/curriculum'

const grade = z.number().int().min(0).max(100).nullable()
export const savedGradeScenario = z.object({
  mode: z.enum(['minimum', 'maximum', 'target', 'manual']), target: z.number().int().min(0).max(100),
  values: z.array(z.number().int().min(0).max(100)).length(3),
  average: z.number().int().min(0).max(100), possible: z.boolean(),
  recorded: z.array(grade).length(3),
  manualIndexes: z.array(z.number().int().min(0).max(2)).optional(),
})
export type SavedGradeScenario = z.infer<typeof savedGradeScenario>
export const SIMULATION_NAME_LIMIT = 80
const officialGrades = z.object({
  primer_parcial: grade,
  segundo_parcial: grade,
  examen_final: grade,
  nota_final: grade,
  convalidada: z.boolean().optional(),
  acreditada: z.boolean().optional(),
})
const simulationSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(SIMULATION_NAME_LIMIT),
  createdAt: z.string(),
  semesters: z.array(z.number().finite()),
  curriculum: z.object({
    originalSemesters: z.array(z.number().finite()),
    labels: z.record(z.string(), z.string()).optional(),
    prerequisites: z.array(z.object({
      id: z.number(),
      materia_predecesora_id: z.number(),
      materia_dependiente_id: z.number(),
    })),
  }).optional(),
  courses: z.array(z.object({
    id: z.number(),
    code: z.string(),
    name: z.string(),
    area: z.string(),
    credits: z.number().int().nonnegative().optional(),
    semester: z.number().finite(),
    originalSemester: z.number().finite().optional(),
    official: officialGrades.nullable(),
    hypothetical: grade,
    scenario: savedGradeScenario.nullable().optional(),
  })),
})

export type Simulation = z.infer<typeof simulationSchema>
export type OfficialGrades = Record<number, (z.infer<typeof officialGrades> & { acreditada?: boolean }) | undefined>

export function isTransferred(grades: z.infer<typeof officialGrades> | null | undefined) {
  return !!grades && (grades.convalidada === true ||
    (grades.primer_parcial === null && grades.segundo_parcial === null &&
      grades.examen_final === null && grades.nota_final !== null))
}

export function accreditedCourses(grades: OfficialGrades) {
  return new Set(Object.entries(grades)
    .filter(([, grade]) => grade?.acreditada === true || isTransferred(grade))
    .map(([id]) => Number(id)))
}

export function simulationScope(accountId: number, context: AcademicContext) {
  return 'skrimal:simulations:v1:' + JSON.stringify([accountId, context.codigo, context.carrera]) + ':'
}

export function readSimulations(scope: string) {
  const simulations: Simulation[] = []
  let invalid = false
  for (const key of Object.keys(window.localStorage)) {
    if (!key.startsWith(scope)) continue
    const raw = window.localStorage.getItem(key)
    if (raw === null) continue
    try {
      const simulation = simulationSchema.parse(JSON.parse(raw))
      if (key !== scope + simulation.id) throw new Error('Identificador de simulación inválido.')
      simulations.push(simulation)
    } catch {
      invalid = true
    }
  }
  return { simulations: simulations.sort((a, b) => a.createdAt.localeCompare(b.createdAt)), invalid }
}

export function saveSimulation(scope: string, simulation: Simulation) {
  const validated = simulationSchema.parse(simulation)
  window.localStorage.setItem(scope + validated.id, JSON.stringify(validated))
}

export function deleteSimulations(scope: string, ids: readonly string[]) {
  for (const id of ids) window.localStorage.removeItem(scope + id)
}

function snapshotCurriculum(curriculum: ActiveCurriculum) {
  return {
    originalSemesters: curriculum.semestres.map(semester => semester.numero),
    labels: Object.fromEntries(curriculum.semestres.map(semester =>
      [String(semester.numero), semester.etiqueta ?? `Semestre ${semester.numero}`])),
    prerequisites: curriculum.prerrequisitos.map(item => ({ ...item })),
  }
}

export function restoreSimulationCurriculum(simulation: Simulation, curriculum: ActiveCurriculum): Simulation {
  const original = snapshotCurriculum(curriculum)
  const originalCourses = new Map(curriculum.semestres.flatMap(semester =>
    semester.materias.map(course => [course.id, { code: course.codigo, semester: semester.numero, credits: course.creditos }] as const),
  ))
  const savedSemesters = simulation.curriculum?.originalSemesters
  // Las simulaciones antiguas conservan la posición editada, pero no la malla de origen.
  if (simulation.courses.length !== originalCourses.size ||
      simulation.courses.some(course => originalCourses.get(course.id)?.code !== course.code) ||
      !original.originalSemesters.every(semester => simulation.semesters.includes(semester)) ||
      (savedSemesters && (savedSemesters.length !== original.originalSemesters.length ||
        !savedSemesters.every(semester => original.originalSemesters.includes(semester))))) {
    return simulation
  }
  return {
    ...simulation,
    curriculum: original,
    courses: simulation.courses.map(course => ({
      ...course,
      originalSemester: course.originalSemester ?? originalCourses.get(course.id)?.semester,
      credits: originalCourses.get(course.id)?.credits,
    })),
  }
}

export function createSimulation(curriculum: ActiveCurriculum, grades: OfficialGrades): Simulation {
  return {
    id: crypto.randomUUID(),
    name: '',
    createdAt: new Date().toISOString(),
    semesters: curriculum.semestres.map(semester => semester.numero),
    curriculum: snapshotCurriculum(curriculum),
    courses: curriculum.semestres.flatMap(semester => semester.materias.map(course => ({
      id: course.id,
      code: course.codigo,
      name: course.nombre,
      area: course.area.nombre,
      credits: course.creditos,
      semester: semester.numero,
      originalSemester: semester.numero,
      official: grades[course.id] ? officialGrades.parse(grades[course.id]) : null,
      hypothetical: null,
    }))),
  }
}
