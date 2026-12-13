import type { Performance } from '../../../types/performance'
import type { OfficialGrades, Simulation } from '../../simulations/simulationStorage'
import { MAX_CREDITS, prerequisitePairs, validatePlanning } from '../../simulations/simulationValidation'

export interface ChartPoint {
  label: string
  value: number
  completesPlan?: boolean
}

export function formatAverage(value: number | null) {
  return value === null ? '—' : value.toFixed(1)
}

/** 1 -> '1ro', 2 -> '2do', 3 -> '3er', 4 -> '4to' (como en el mockup). */
export function ordinal(number: number) {
  const endings: Record<number, string> = { 1: 'ro', 2: 'do', 3: 'er', 7: 'mo', 8: 'vo', 9: 'no', 10: 'mo' }
  return `${number}${endings[number] ?? 'to'}`
}

/** Acreditaciones oficiales fechables, incluidas las del semestre en curso. */
export function officialProgress(performance: Performance): ChartPoint[] {
  return performance.progreso.puntos.map(point => ({ label: formatPeriod(point.periodo), value: point.acreditadas_acumuladas }))
}

type PlannedCourse = Simulation['courses'][number]

const isPrep = (course: PlannedCourse) => /^\s*PREPA/i.test(course.name)
const excludedPeriod = (label?: string) => /VERANO|INVIERNO|PREPA/i.test(label ?? '')

/** Solo indica diferencias comprobadas entre las dos lecturas oficiales del mismo nodo. */
export function hasAcademicChanges(simulation: Simulation, current: OfficialGrades) {
  return simulation.courses.some(course => {
    const latest = current[course.id]
    const label = simulation.curriculum?.labels?.[course.originalSemester ?? course.semester]
    if (!latest || isPrep(course) || excludedPeriod(label)) return false
    const saved = course.official
    // createSimulation guarda null cuando el GET original no devolvió inscripción para ese nodo.
    for (const key of ['acreditada', 'convalidada'] as const) {
      const previous = saved === null ? false : saved[key]
      if (previous !== undefined && typeof latest[key] === 'boolean' && previous !== latest[key]) return true
    }
    return (['primer_parcial', 'segundo_parcial', 'examen_final', 'nota_final'] as const).some(key =>
      latest[key] !== undefined && latest[key] !== (saved?.[key] ?? null))
  })
}

function regularPeriod(label: string) {
  const term = label.trim().toUpperCase().replace(/\s+/g, '')
    .replace(/^PRIMERO(\d{4})$/, '$1-I').replace(/^SEGUNDO(\d{4})$/, '$1-II')
  const match = /^(\d{4})-(I|II|1|2)$/.exec(term)
  return match ? Number(match[1]) * 2 + Number(['II', '2'].includes(match[2])) : undefined
}

function periodLabel(period: number) {
  return `${Math.floor(period / 2)}-${period % 2 ? 'II' : 'I'}`
}

export function formatPeriod(label: string) {
  const period = regularPeriod(label)
  return period === undefined ? label : periodLabel(period)
}

function passesPlan(course: PlannedCourse) {
  if (course.scenario) {
    const grade = course.official
    const recorded = [grade?.primer_parcial ?? null, grade?.segundo_parcial ?? null, grade?.examen_final ?? null]
    if (course.scenario.recorded.some((value, index) => value !== recorded[index])) return false
  }
  const result = course.scenario?.average ?? course.hypothetical
  return result === null || result >= 60
}

/** Parte de las acreditaciones guardadas y acumula aprobaciones compatibles en cada posición del plan. */
export function projectedProgress(simulation: Simulation): ChartPoint[] {
  const { curriculum } = simulation
  const labels = curriculum?.labels ?? {}
  const excluded = (position: number) => excludedPeriod(labels[position])
  const positions = [...new Set(simulation.semesters)].filter(position => !excluded(position)).sort((a, b) => a - b)
  const courses = simulation.courses.filter(course => !isPrep(course))
  const origin = (course: PlannedCourse) => course.originalSemester ?? course.semester
  const observed = courses.filter(course => course.official && !excluded(origin(course)))
  const transfers = new Set(observed.filter(course => course.official?.convalidada).map(course => course.code))
  const approved = new Set(observed.filter(course => course.official?.acreditada || course.official?.convalidada)
    .map(course => course.code))
  const lastObserved = observed.length ? Math.max(...observed.map(origin)) : undefined
  const lastAttempt = new Map<string, number>()
  for (const course of observed) {
    if (course.official?.nota_final != null) {
      lastAttempt.set(course.code, Math.max(lastAttempt.get(course.code) ?? -Infinity, origin(course)))
    }
  }

  // Solo extender un calendario si las etiquetas guardadas concuerdan con las distancias entre posiciones.
  const offsets = new Set<number>()
  for (const position of positions) {
    const period = regularPeriod(labels[position] ?? '')
    if (period !== undefined) offsets.add(period - position)
  }
  const [offset] = offsets
  function periodAt(position: number) {
    const direct = regularPeriod(labels[position] ?? '')
    if (direct !== undefined) return direct
    if (offsets.size === 1 && Number.isInteger(position + offset) &&
        !simulation.semesters.some(other => excluded(other) && Number.isInteger(position - other)) &&
        (!labels[position] || /^Semestre [\d.]+$/i.test(labels[position]))) return position + offset
  }
  function labelAt(position: number) {
    const period = periodAt(position)
    return period === undefined ? `Semestre ${position}` : periodLabel(period)
  }
  const created = new Date(simulation.createdAt)
  const creationTerm = created.getUTCFullYear() * 2 + Number(created.getUTCMonth() >= 6)
  const closed = positions.filter(position => {
    const period = periodAt(position)
    return period !== undefined && period < creationTerm
  })
  const basePosition = Math.max(lastObserved ?? -Infinity, closed.at(-1) ?? -Infinity)
  const points: ChartPoint[] = [{ label: Number.isFinite(basePosition) ? labelAt(basePosition) : 'Base guardada', value: approved.size }]
  if (!curriculum) return points

  // Las relaciones usan IDs de nodo; el código identifica a la materia incluso si aparece en dos nodos.
  const codes = new Map(courses.map(course => [course.id, course.code]))
  const satisfied = new Set(simulation.courses.filter(course => !codes.has(course.id) || approved.has(course.code))
    .map(course => course.id))
  const pairs = prerequisitePairs(curriculum.prerequisites, satisfied).filter(pair => !pair.indirect)
  const planned = courses.filter(course => positions.includes(course.semester))
  // Solo las convalidaciones explícitas están exentas; una nota final aislada no prueba convalidación.
  const workload = new Map<string, PlannedCourse>()
  for (const course of planned) {
    if (!transfers.has(course.code)) workload.set(`${course.semester}:${course.code}`, { ...course, official: null })
  }
  const load = validatePlanning({ ...simulation, courses: [...workload.values()] }, []).semesters
  const required = new Set(codes.values()).size
  const calendar = positions.map(periodAt).filter(period => period !== undefined)
  let validPlan = calendar.every((period, i) => i === 0 || period > calendar[i - 1])
  let completion: ChartPoint | undefined

  for (const position of positions) {
    if (position < basePosition || closed.includes(position)) continue
    const termCourses = planned.filter(course => course.semester === position)
    if (position === lastObserved && periodAt(position) === undefined &&
        !observed.some(course => origin(course) === position && course.official?.nota_final == null &&
          !approved.has(course.code))) continue
    const knownLoad = termCourses.every(course => transfers.has(course.code) || course.credits !== undefined)
    const before = approved.size
    if (knownLoad && load.get(position)!.credits <= MAX_CREDITS) {
      // Un intento cerrado exige una recursada posterior, incluso si la materia figura en dos nodos.
      const candidates = termCourses.filter(course => position > (lastAttempt.get(course.code) ?? -Infinity) && passesPlan(course))
      // Cada pasada resuelve otro eslabón del mismo período. Un ciclo queda pendiente.
      let previous: number
      do {
        previous = approved.size
        for (const course of candidates) {
          if (pairs.every(pair => codes.get(pair.successor) !== course.code ||
              approved.has(codes.get(pair.source) ?? ''))) approved.add(course.code)
        }
      } while (approved.size > previous)
      if (candidates.some(course => !approved.has(course.code))) validPlan = false
    } else validPlan = false
    const label = labelAt(position)
    if (points.at(-1)?.label === label) points.pop()
    const point = { label, value: approved.size }
    points.push(point)
    if (before < required && approved.size === required && periodAt(position) !== undefined) completion = point
  }
  if (validPlan && completion) completion.completesPlan = true
  return points
}
