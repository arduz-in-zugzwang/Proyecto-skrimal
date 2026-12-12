import { expect, test } from '@playwright/test'
import { createSimulation, accreditedCourses, savedGradeScenario } from '../../src/features/simulations/simulationStorage'
import { validatePlanning, prerequisitePairs } from '../../src/features/simulations/simulationValidation'
import type { ActiveCurriculum } from '../../src/types/curriculum'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SimulationGradePanel } from '../../src/features/simulations/SimulationGradePanel'
import type { CourseDetail } from '../../src/types/curriculum'

test('copia la distribución personal y conserva convalidaciones sin sumarlas a la carga', () => {
  const curriculum: ActiveCurriculum = {
    carrera: { id: 1, nombre: 'Sistemas' }, malla: { id: 1, nombre: 'Plan', version: 1, pdf: null },
    semestres: [
      { id: 1, numero: .5, etiqueta: '2025-Verano', materias: [
        { id: 1, materia_id: 1, codigo: 'S1', nombre: 'Especialidad', creditos: 25, area: { id: 1, nombre: 'Proyectos' } },
      ] },
      { id: 2, numero: 1, etiqueta: '2025-I', materias: [
        { id: 2, materia_id: 2, codigo: 'EN1', nombre: 'English', creditos: 12, area: { id: 2, nombre: 'Idiomas' } },
      ] },
    ],
    prerrequisitos: [{ id: 1, materia_predecesora_id: 2, materia_dependiente_id: 1 }],
  }
  const grades = { 2: { primer_parcial: null, segundo_parcial: null, examen_final: null, nota_final: 80, convalidada: true } }
  const plan = createSimulation(curriculum, grades)
  plan.name = 'Mi plan'
  expect(plan.courses.map(course => course.semester)).toEqual([.5, 1])
  const pairs = prerequisitePairs(plan.curriculum!.prerequisites)
  const result = validatePlanning(plan, pairs)
  expect(result.issues).toEqual([])
  expect(result.semesters.get(1)).toMatchObject({ credits: 0, recognized: 12 })
  expect(accreditedCourses(grades).has(2)).toBe(true)
  plan.courses[0].semester = 1
  const moved = validatePlanning(plan, pairs)
  expect(moved.semesters.get(1)).toMatchObject({ credits: 25, recognized: 12 })
  expect(moved.issues).toEqual([])
  expect(moved.underMinimum.has(1)).toBe(false)
  expect(plan.courses.reduce((sum, course) => sum + (course.credits ?? 0), 0)).toBe(37)
  grades[2].nota_final = 99
  curriculum.semestres[0].materias[0].nombre = 'Cambio posterior'
  expect(plan.courses[1].official?.nota_final).toBe(80)
  expect(plan.courses[0].name).toBe('Especialidad')
  expect(plan.curriculum?.labels?.['0.5']).toBe('2025-Verano')
})

test('una nota cero no es un parcial vacío', () => {
  const grades = { 1: { primer_parcial: 0, segundo_parcial: null, examen_final: null, nota_final: 80 } }
  expect(accreditedCourses(grades).size).toBe(0)
})

test('la convalidación también satisface la cadena de prerrequisitos', () => {
  const edges = [
    { id: 1, materia_predecesora_id: 1, materia_dependiente_id: 2 },
    { id: 2, materia_predecesora_id: 2, materia_dependiente_id: 3 },
  ]
  expect(prerequisitePairs(edges, new Set([2]))).toEqual([])
  expect(prerequisitePairs(edges)).toHaveLength(3)
})

test('los escenarios conservan objetivo, parciales y base oficial al serializar', () => {
  const scenario = savedGradeScenario.parse(JSON.parse(JSON.stringify({
    mode: 'target', target: 70, values: [80, 65, 65], average: 70, possible: true,
    recorded: [80, null, null],
  })))
  expect(scenario.values).toEqual([80, 65, 65])
  expect(scenario.recorded).toEqual([80, null, null])
  expect(scenario.target).toBe(70)
  expect(savedGradeScenario.safeParse({ ...scenario, target: 101 }).success).toBe(false)
})

test('el detalle de simulación conserva historial y selector sin permitir fechas', () => {
  const detail: CourseDetail = {
    id: 1, materia_id: 1, codigo: 'A', nombre: 'Materia', creditos: 4, semestre_original: 1,
    descripcion: null, prerrequisitos: [], sucesoras: [], estado_resumen: null,
    intentos: [1, 2].map(id => ({
      id, numero: id, estado_registrado: 'cursado',
      periodo: { id, nombre: `Periodo ${id}`, inicio: '2026-01-01', fin: '2026-12-31' },
      calificacion: { notas: { parcial_1: 80, parcial_2: null, examen_final: null, final: null },
        faltas: { parcial_1: 2, parcial_2: 1, examen_final: 3, total: 6 } },
    })),
  }
  const saved = savedGradeScenario.parse({ mode: 'target', target: 70, values: [80, 65, 65],
    average: 70, possible: true, recorded: [80, null, null] })
  const render = () => renderToStaticMarkup(createElement(SimulationGradePanel, { detail, saved, onChange: () => {} }))
  let html = render()
  for (const text of ['Historial académico', 'Período académico', 'Periodo 1', 'Periodo 2',
    'Nota final oficial', 'Parcial 1', 'Faltas', 'Nota objetivo', 'Simular nota mínima final']) expect(html).toContain(text)
  expect(html).not.toContain('Ingresar fechas')
  expect(html).toContain('Promedio final simulado: <strong>70</strong>')
  expect(html).toContain('Faltas totales</span><strong>6</strong>')
  detail.intentos[0].calificacion!.notas.final = 90
  html = render()
  expect(html).toContain('Nota final oficial')
  expect(html).not.toContain('Nota objetivo')
  expect(html).not.toContain('Simular nota mínima final')
})
