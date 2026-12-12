import { isTransferred, type Simulation } from './simulationStorage'

export const MIN_CREDITS = 21
export const MAX_CREDITS = 30

export interface PlanningIssue {
  key: string
  severity: number
  message: string
}

export function prerequisitePairs(prerequisites: NonNullable<Simulation['curriculum']>['prerequisites'],
  transferred: ReadonlySet<number> = new Set()) {
  const direct = new Map<number, number[]>()
  for (const { materia_predecesora_id: source, materia_dependiente_id: successor } of prerequisites) {
    // La convalidación satisface la materia y corta sus requisitos previos.
    if (transferred.has(source) || transferred.has(successor)) continue
    const successors = direct.get(source) ?? []
    successors.push(successor)
    direct.set(source, successors)
  }

  return [...direct].flatMap(([source, successors]) => {
    const visited = new Set([source])
    const queue = [...successors]
    const pairs: { source: number; successor: number; indirect: boolean }[] = []
    for (const successor of queue) {
      if (visited.has(successor)) continue
      visited.add(successor)
      pairs.push({ source, successor, indirect: !successors.includes(successor) })
      queue.push(...(direct.get(successor) ?? []))
    }
    return pairs
  }).sort((a, b) => Number(a.indirect) - Number(b.indirect))
}

export function validatePlanning(plan: Simulation, pairs: ReturnType<typeof prerequisitePairs>) {
  const byId = new Map(plan.courses.map(course => [course.id, course]))
  const semesters = new Map(plan.semesters.map(semester => [semester, { credits: 0, recognized: 0, seminar: false }]))
  for (const course of plan.courses) {
    const semester = semesters.get(course.semester)
    if (!semester) continue
    if (isTransferred(course.official)) semester.recognized += course.credits ?? 0
    else semester.credits += course.credits ?? 0
    semester.seminar ||= course.name.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim()
      .replace(/\s+/g, ' ').toUpperCase() === 'SEMINARIO DE GRADO'
  }

  const issues: PlanningIssue[] = []
  const underMinimum = new Set<number>()
  for (const { source, successor, indirect } of pairs) {
    const before = byId.get(source)
    const after = byId.get(successor)
    if (!before || !after || isTransferred(before.official) || before.semester <= after.semester) continue
    issues.push({
      key: `prerequisite:${source}:${successor}`,
      severity: before.semester - after.semester,
      message: `${before.name} (semestre ${before.semester}) es prerrequisito ${indirect ? 'indirecto ' : ''}de ${after.name} (semestre ${after.semester}). Debe ir antes o en el mismo semestre.`,
    })
  }
  for (const [semester, { credits, seminar }] of semesters) {
    if (credits > MAX_CREDITS) {
      issues.push({
        key: `credits:${semester}`,
        severity: credits - MAX_CREDITS,
        message: `El semestre ${semester} tendría ${credits} créditos. El máximo es ${MAX_CREDITS}.`,
      })
    }
    if (!seminar && credits < MIN_CREDITS) underMinimum.add(semester)
  }

  return { issues, underMinimum, semesters }
}
