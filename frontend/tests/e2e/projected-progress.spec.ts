import { expect, test } from '@playwright/test'
import { hasAcademicChanges, projectedProgress } from '../../src/features/performance/utils/performance'
import { createSimulation, type OfficialGrades, type Simulation } from '../../src/features/simulations/simulationStorage'

const grades = (nota_final: number | null, acreditada = false) => ({
  primer_parcial: null, segundo_parcial: null, examen_final: null, nota_final, acreditada,
})
const course = (id: number, semester: number, credits = 4, code = String(id)) => ({ id, semester, credits, code })
function plan(rows: ReturnType<typeof course>[], official: OfficialGrades = {}, edges: number[][] = []) {
  const positions = [...new Set(rows.map(row => row.semester))]
  const snapshot = createSimulation({
    carrera: { id: 1, nombre: 'Carrera' }, malla: { id: 1, nombre: 'Plan', version: 1, pdf: null },
    semestres: positions.map(numero => ({ id: numero, numero, materias: rows.filter(row => row.semester === numero)
      .map(row => ({ id: row.id, materia_id: Number(row.code), codigo: row.code, nombre: 'Materia ' + row.id,
        creditos: row.credits, area: { id: 1, nombre: 'Área' } })) })),
    prerrequisitos: edges.map(([source, successor], id) => ({ id, materia_predecesora_id: source, materia_dependiente_id: successor })),
  }, official)
  snapshot.name = 'Plan de prueba'
  snapshot.createdAt = '2026-03-04T12:00:00Z'
  return snapshot
}
const values = (snapshot: Simulation) => projectedProgress(snapshot).map(point => point.value)

test('aviso compara la base oficial, incluidas notas cero y acreditaciones explícitas', () => {
  const snapshot = plan([course(1, 1), course(2, 2)], { 1: grades(null) })
  snapshot.createdAt = '2000-01-01T00:00:00Z'
  snapshot.courses[0].hypothetical = 100
  const initial = projectedProgress(snapshot)
  expect(hasAcademicChanges(snapshot, { 1: grades(null) })).toBe(false)
  expect(hasAcademicChanges(snapshot, { 1: { ...grades(null), primer_parcial: 0 } })).toBe(true)
  expect(hasAcademicChanges(snapshot, { 1: grades(null, true) })).toBe(true)
  expect(hasAcademicChanges(snapshot, { 2: { ...grades(null), convalidada: true } })).toBe(true)
  expect(projectedProgress(snapshot)).toEqual(initial)
})

test('aviso omite comparaciones sin nodo actual o sin una marca histórica equivalente', () => {
  const snapshot = plan([course(1, 1)], { 1: grades(80) })
  delete snapshot.courses[0].official!.acreditada
  expect(hasAcademicChanges(snapshot, {})).toBe(false)
  expect(hasAcademicChanges(snapshot, { 1: grades(80, true) })).toBe(false)
  expect(hasAcademicChanges(snapshot, { 1: grades(81, true) })).toBe(true)
})

test('deduplica aprobaciones y convalidaciones por código y conserva la base guardada', () => {
  const original = { 1: grades(81, true), 2: { ...grades(null), convalidada: true }, 3: grades(75, true) }
  const snapshot = plan([course(1, 1), course(2, 1), course(3, 1, 4, '1'), course(4, 2)], original, [[3, 4]])
  original[1].acreditada = false
  expect(projectedProgress(snapshot)).toEqual([{ label: 'Semestre 1', value: 2 }, { label: 'Semestre 2', value: 3 }])
})

test('aplica 0, 59, 60 y los promedios alcanzables calculados por el editor', () => {
  const snapshot = plan([1, 2, 3, 4, 5, 6].map(id => course(id, 1)))
  const [zero, below, pass, reachable, unreachable] = snapshot.courses
  zero.hypothetical = 0
  below.hypothetical = 59
  pass.hypothetical = 60
  reachable.scenario = { mode: 'target', target: 100, recorded: [40, null, null], values: [40, 100, 100],
    average: 80, possible: false }
  reachable.official = { ...grades(null), primer_parcial: 40 }
  unreachable.scenario = { mode: 'target', target: 60, recorded: [0, 0, null], values: [0, 0, 100],
    average: 33, possible: false }
  unreachable.official = { ...grades(null), primer_parcial: 0, segundo_parcial: 0 }
  expect(values(snapshot).at(-1)).toBe(3) // 60, promedio 80 y materia sin nota hipotética
})

test('proyecta la recursada posterior y conserva pendientes las reprobadas e históricas sin mover', () => {
  const snapshot = plan([course(1, 1), course(2, 1), course(3, 1), course(4, 2)], { 1: grades(59), 2: grades(0) })
  snapshot.curriculum!.labels = { 1: 'SEGUNDO2025', 2: 'PRIMERO2026' }
  snapshot.courses[1].semester = 2
  snapshot.courses[0].hypothetical = 100
  expect(values(snapshot)).toEqual([0, 2])
})

test('resuelve cadenas en el mismo período; una reprobación solo bloquea sus sucesoras', () => {
  const snapshot = plan([course(3, 1), course(2, 1), course(1, 1), course(4, 1), course(5, 2)], {},
    [[1, 2], [2, 3], [3, 5]])
  expect(values(snapshot)).toEqual([0, 4, 5])
  snapshot.courses[2].hypothetical = 59
  expect(values(snapshot)).toEqual([0, 1, 1])
})

test('30 créditos permiten proyectar; 31 bloquean ese período y sus dependientes', () => {
  const snapshot = plan([course(1, 1, 15), course(2, 1, 15), course(3, 2), course(4, 2)], {}, [[2, 4]])
  expect(values(snapshot)).toEqual([0, 2, 4])
  snapshot.courses[0].credits = 16
  expect(values(snapshot)).toEqual([0, 0, 1])
})

test('excluye intensivos y preparatorios; conserva huecos y posiciones fraccionarias', () => {
  const snapshot = plan([course(1, .5), course(2, 1), course(3, 1.5), course(4, 2.5), course(5, 2.5), course(6, 4)],
    { 1: grades(80, true), 2: grades(90, true) })
  snapshot.curriculum!.labels = { '0.5': '2025-Verano', 1: '2025-II', '1.5': 'INVIERNO2026' }
  snapshot.courses[4].name = 'Prepa Matemáticas'
  expect(projectedProgress(snapshot)).toEqual([
    { label: '2025-II', value: 1 }, { label: 'Semestre 2.5', value: 2 }, { label: '2027-I', value: 3 },
  ])
})

test('una copia sin créditos o prerrequisitos conserva la parte demostrable', () => {
  const snapshot = plan([course(1, 1), course(2, 2), course(3, 3)], { 1: grades(60, true) })
  delete snapshot.courses[1].credits
  expect(values(snapshot)).toEqual([1, 1, 2])
  delete snapshot.curriculum
  expect(projectedProgress(snapshot)).toEqual([{ label: 'Semestre 1', value: 1 }])
})

test('exime la convalidación, deduplica su carga y cuenta la carga de una recursada', () => {
  const snapshot = plan([course(1, 1, 20), course(2, 1, 20, '1'), course(3, 1, 16), course(4, 2, 14)],
    { 2: { ...grades(null), convalidada: true }, 3: grades(59) })
  snapshot.courses[2].semester = 2
  expect(values(snapshot)).toEqual([1, 3])
  snapshot.courses[3].credits = 15
  expect(values(snapshot)).toEqual([1, 1])
})

test('un período extraordinario numerado no sirve para extrapolar el calendario regular', () => {
  const snapshot = plan([course(1, 1), course(2, 2), course(3, 3)], { 1: grades(70, true) })
  snapshot.curriculum!.labels = { 1: '2025-II', 2: 'VERANO2026' }
  expect(projectedProgress(snapshot)).toEqual([{ label: '2025-II', value: 1 }, { label: 'Semestre 3', value: 2 }])
})
