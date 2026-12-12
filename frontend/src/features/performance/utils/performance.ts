import type { Performance } from '../../../types/performance'
import type { Simulation } from '../../simulations/simulationStorage'

export interface ChartPoint {
  label: string
  value: number
}

export function formatAverage(value: number | null) {
  return value === null ? '—' : value.toFixed(1)
}

/** 1 -> '1ro', 2 -> '2do', 3 -> '3er', 4 -> '4to' (como en el mockup). */
export function ordinal(number: number) {
  const endings: Record<number, string> = { 1: 'ro', 2: 'do', 3: 'er', 7: 'mo', 8: 'vo', 9: 'no', 10: 'mo' }
  return `${number}${endings[number] ?? 'to'}`
}

/** '2025-I' -> '2025-II' -> '2026-I'. Si la etiqueta no tiene ese formato, se numera. */
export function nextPeriod(label: string, steps: number) {
  const match = /^(\d{4})-(I|II)$/.exec(label)
  if (!match) return `Semestre +${steps}`
  const index = Number(match[1]) * 2 + (match[2] === 'II' ? 1 : 0) + steps
  return `${Math.floor(index / 2)}-${index % 2 ? 'II' : 'I'}`
}

/** Avance oficial: materias aprobadas acumuladas al terminar cada semestre cursado. */
export function officialProgress(performance: Performance): ChartPoint[] {
  return performance.semestres.map(semester => ({ label: semester.etiqueta, value: semester.aprobadas_acumuladas }))
}

/**
 * Avance proyectado de una simulación: desde el último semestre terminado, cada semestre
 * siguiente suma las materias pendientes que la simulación ubica hasta ese semestre de la malla.
 */
export function projectedProgress(performance: Performance, simulation: Simulation, approved: ReadonlySet<number>): ChartPoint[] {
  const finished = performance.semestres.length
  const last = performance.semestres.at(-1)
  const start = last
    ? { label: last.etiqueta, value: last.aprobadas_acumuladas }
    : { label: performance.actual ? nextPeriod(performance.actual.etiqueta, -1) : 'Inicio', value: 0 }
  const pending = simulation.courses.filter(course => !approved.has(course.id))
  if (!pending.length) return []
  const lastSemester = Math.max(...pending.map(course => course.semester), finished + 1)

  const points: ChartPoint[] = [start]
  for (let semester = finished + 1; semester <= lastSemester; semester += 1) {
    points.push({
      label: semester === finished + 1 && performance.actual ? performance.actual.etiqueta : nextPeriod(start.label, semester - finished),
      value: start.value + pending.filter(course => course.semester <= semester).length,
    })
  }
  return points
}
