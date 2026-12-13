import { expect, test } from '@playwright/test'

test.use({ hasTouch: true })

const context = { codigo: '00201', carrera: 'Sistemas', id_malla: 1, malla: 'Malla A' }
const semester = (numero: number, etiqueta: string, periodos: string[], promedio: number | null, aprobadas: number,
                  pendientes = 0, en_curso = false) =>
  ({ numero, periodo: periodos[0], etiqueta, periodos, promedio, pendientes, creditos: 20, materias: 5, en_curso,
     aprobadas_acumuladas: aprobadas })
const final = (nota_final: number) =>
  ({ primer_parcial: null, segundo_parcial: null, examen_final: null, nota_final, acreditada: true })

test('muestra los promedios oficiales y distingue el avance proyectado de cada simulación', async ({ page }) => {
  await page.route('**/api/v1/auth/**', route => route.fulfill({ json: {
    usuario: { id: 10, nombre: 'Demo' }, access: 'solo-prueba', expires_at: Date.now() / 1000 + 900,
    contexto: context, codigos: [context],
  } }))
  await page.route(/\/api\/v1\/curriculum\/active\/(\?.*)?$/, route => route.fulfill({ json: {
    carrera: { id: 1, nombre: 'Ingeniería de Sistemas' }, malla: { id: 1, nombre: 'Malla A', version: 1, pdf: null },
    semestres: [], prerrequisitos: [],
  } }))
  await page.route('**/academic-records/grades/active/', route => route.fulfill({ json: {} }))
  let performance = {
    semestres: [semester(1, '2025-I', ['PRIMERO2025'], 86.75, 2), semester(2, '2025-II', ['SEGUNDO2025', 'VERANO2026'], 79.87, 3)],
    actual: semester(3, '2026-I', ['PRIMERO2026'], null, 3, 2, true),
    acumulado: { promedio: 84.78, creditos: 40, materias: 3 },
    progreso: {
      total_materias: 59, acreditadas: 3, pendientes_malla: 56, porcentaje: 5.08,
      puntos: [{ periodo: '2025-I', acreditadas_acumuladas: 2 }, { periodo: '2025-II', acreditadas_acumuladas: 2 },
        { periodo: '2026-I', acreditadas_acumuladas: 3 }],
    },
  }
  await page.route('**/api/v1/academic-records/performance/active/', route => route.fulfill({ json: performance }))

  // Una simulación con 3 materias pendientes en los semestres 3 y 4 de la malla.
  const id = '7a2c1f3e-5b6d-4e8f-9a0b-1c2d3e4f5a6b'
  const course = (courseId: number, semesterNumber: number) => ({ id: courseId, code: `M${courseId}`, name: `M${courseId}`, area: 'A',
    credits: 4, semester: semesterNumber, originalSemester: semesterNumber, official: courseId <= 3 ? final(80) : null, hypothetical: null })
  const simulation = { id, name: 'Simulación A', createdAt: '2026-03-01T00:00:00Z', semesters: [1, 2, 3, 4, 5],
    curriculum: { originalSemesters: [1, 2, 3, 4], labels: { 1: 'PRIMERO2025', 2: 'SEGUNDO2025', 3: '2026-I' }, prerequisites: [] },
    courses: [course(1, 1), course(2, 1), course(3, 2), course(4, 3), course(5, 4), course(6, 4)] }
  const prefix = 'skrimal:simulations:v1:' + JSON.stringify([10, context.codigo, context.carrera]) + ':'
  const other = { ...simulation, id: '9a2c1f3e-5b6d-4e8f-9a0b-1c2d3e4f5a6b', name: 'Simulación B', createdAt: '2026-03-02T00:00:00Z',
    courses: simulation.courses.map(item => item.id === 4 ? { ...item, hypothetical: 0 } : item) }
  const undated = { ...simulation, id: '8a2c1f3e-5b6d-4e8f-9a0b-1c2d3e4f5a6b', name: 'Plan sin calendario',
    createdAt: '2026-03-03T00:00:00Z', curriculum: { ...simulation.curriculum, labels: {} } }
  await page.addInitScript(({ prefix, simulations }) => {
    for (const item of simulations) localStorage.setItem(prefix + item.id, JSON.stringify(item))
  }, { prefix, simulations: [simulation, other, undated] })

  await page.goto('/mi-carrera')
  await page.getByRole('link', { name: 'Ver mi trayectoria' }).click()
  await expect(page).toHaveURL(/\/mi-carrera\/trayectoria$/)
  await expect(page.getByRole('heading', { name: 'Mi Trayectoria' })).toBeVisible()

  const stat = (title: string) => page.locator('.performance-stat', { has: page.getByRole('heading', { name: title }) })
  const history = page.locator('details', { has: page.getByText('Historial de promedios', { exact: true }) })
  await expect(history).toHaveJSProperty('open', false)
  await history.locator('summary').click()
  await expect(stat('Promedio de 1ro semestre')).toContainText('86.8')
  await expect(stat('Promedio de 2do semestre')).toContainText('79.9')
  // PB-19: cada promedio con su periodo, en orden; el periodo con notas faltantes no se calcula.
  await expect(stat('Promedio de 1ro semestre')).toContainText('2025-I')
  await expect(stat('Promedio de 2do semestre')).toContainText('2025-II + VERANO2026')
  await expect(stat('Promedio actual')).toContainText('—')
  await expect(stat('Promedio actual')).toContainText('Pendiente: faltan 2 notas finales')
  await expect(page.locator('.performance-stat input, .performance-stat [contenteditable]')).toHaveCount(0)
  await expect(stat('Promedio acumulado')).toContainText('84.8')

  // La serie oficial incluye el semestre actual. La simulación conserva su base anterior.
  const chart = page.getByRole('group', { name: /Materias aprobadas acumuladas/ })
  const progress = page.getByText('3/59 acreditadas · 56 pendientes · 5,08 % de avance', { exact: true })
  await expect(progress).toBeVisible()
  const legend = page.locator('.progress-chart-legend span')
  await expect(legend).toHaveText(['Avance oficial'])
  await expect(chart.locator('polyline')).toHaveCount(1)
  await expect(chart.locator('text[text-anchor="end"]')).toHaveText(['0', '2', '4', '6', '8'])
  const tip = page.getByRole('tooltip')
  const official = chart.getByRole('button', { name: 'Avance oficial · 2025-I · 2 acreditadas' })
  const layout = page.getByRole('heading', { name: 'Rendimiento académico' })
  const before = await layout.boundingBox()
  await official.hover()
  await expect(tip).toContainText('Avance oficial')
  await expect(tip).toContainText('Período · 2025-I')
  await expect(tip).toContainText('2 acreditadas · 57 pendientes')
  await expect(tip).toContainText('3,39 % de avance')
  await expect(tip).not.toContainText('Finalización estimada')
  expect(await layout.boundingBox()).toEqual(before)
  await layout.hover()
  await expect(tip).toBeHidden()
  await page.getByText('Simulaciones', { exact: true }).click()
  const first = page.getByRole('checkbox', { name: simulation.name })
  const second = page.getByRole('checkbox', { name: other.name })
  await first.check()
  await second.check()
  await expect(chart).toHaveAccessibleName(/Avance oficial: 2025-I 2, 2025-II 2, 2026-I 3\. Simulación A: 2025-II 3, 2026-I 4, 2026-II 6/)
  await expect(chart).toHaveAccessibleName(/Simulación B: 2025-II 3, 2026-I 3, 2026-II 5/)
  await expect(progress).toBeVisible()
  await expect(legend).toHaveText(['Avance oficial', simulation.name, other.name])
  await page.getByText('Simulaciones', { exact: true }).click()
  const projected = chart.getByRole('button', { name: 'Simulación A · 2026-I · 4 acreditadas' })
  await projected.focus()
  await expect(tip).toContainText('Proyección · Simulación A')
  await expect(tip).toContainText('4 acreditadas · 55 pendientes')
  await expect(tip).toContainText('6,78 % de avance')
  await expect(tip).toContainText('Plan incompleto')
  await projected.press('Escape')
  await expect(tip).toBeHidden()
  await projected.press('Enter')
  await expect(tip).toBeVisible()
  await projected.press('Tab')
  await expect(tip).toContainText('Período · 2026-II')
  await page.getByText('Simulaciones', { exact: true }).click()
  await first.uncheck()
  await expect(legend).toHaveText(['Avance oficial', other.name])
  await expect(chart.locator('polyline').nth(1)).toHaveAttribute('stroke', '#a0521c')
  await expect(chart.locator('polyline').nth(1)).toHaveAttribute('stroke-dasharray', '2 6')
  await second.uncheck()
  await expect(legend).toHaveText(['Avance oficial'])
  for (const item of [simulation, other]) {
    expect(await page.evaluate(key => localStorage.getItem(key), prefix + item.id)).toBe(JSON.stringify(item))
  }

  // Al sincronizar nuevas notas, los resultados se actualizan al volver a la pestaña.
  performance = { ...performance, progreso: { ...performance.progreso, total_materias: 6, pendientes_malla: 3, porcentaje: 50 }, acumulado: { ...performance.acumulado, promedio: 88 } }
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(stat('Promedio acumulado')).toContainText('88.0')

  await first.check()
  await second.check()
  const noCalendar = page.getByRole('checkbox', { name: undated.name })
  await noCalendar.check()
  await page.getByText('Simulaciones', { exact: true }).click()
  await projected.tap()
  await expect(tip).toContainText('4 acreditadas · 2 pendientes')
  await expect(tip).toContainText('66,67 % de avance')
  // El plan alcanza el total en 2026-II y también contiene el semestre vacío de 2027-I.
  await expect(tip).toContainText('Finalización estimada · 2026-II')
  await layout.tap()
  await expect(tip).toBeHidden()
  await chart.getByRole('button', { name: 'Simulación B · 2027-I · 5 acreditadas' }).focus()
  await expect(tip).toContainText('Plan incompleto')
  await chart.getByRole('button', { name: 'Plan sin calendario · Semestre 4 · 6 acreditadas' }).focus()
  await expect(tip).toContainText('Fecha no disponible')
  await page.getByText('Simulaciones', { exact: true }).click()
  await first.uncheck()
  await second.uncheck()
  await noCalendar.uncheck()

  await page.route('**/api/v1/academic-records/performance/active/', route => route.fulfill({ json: {
    semestres: [], actual: null, acumulado: { promedio: null, creditos: 0, materias: 0 },
    progreso: { total_materias: 59, acreditadas: 0, pendientes_malla: 59, porcentaje: 0, puntos: [] },
  } }))
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(page.getByText('0/59 acreditadas · 59 pendientes · 0 % de avance', { exact: true })).toBeVisible()
  await expect(chart.locator('circle')).toHaveCount(0)
})

test('aviso ordena solo el selector, conserva la curva y respeta el contexto académico', async ({ page }) => {
  let active = context
  await page.route('**/api/v1/auth/**', route => route.fulfill({ json: {
    usuario: { id: 10, nombre: 'Demo' }, access: 'solo-prueba', expires_at: Date.now() / 1000 + 900,
    contexto: active, codigos: [active],
  } }))
  await page.route('**/academic-records/performance/active/', route => route.fulfill({ json: {
    semestres: [], actual: null, acumulado: { promedio: null, creditos: 0, materias: 0 },
    progreso: { puntos: [], acreditadas: 0, total_materias: 1, pendientes_malla: 1, porcentaje: 0 },
  } }))
  let grade = 80
  await page.route('**/academic-records/grades/active/', route => route.fulfill({ json: { 1: final(grade) } }))
  const prefix = 'skrimal:simulations:v1:' + JSON.stringify([10, context.codigo, context.carrera]) + ':'
  const saved = ['Primera', 'Segunda'].map((name, i) => ({
    name, id: `00000000-0000-4000-8000-00000000000${i}`, createdAt: `2025-01-0${i + 1}`, semesters: [1],
    courses: [1, 2].map(id => ({ id, code: `M${id}`, name: `Materia ${id}`, area: 'A', semester: 1, credits: 4,
      official: final(80 + i), hypothetical: null })),
  }))
  await page.addInitScript(({ prefix, saved }) => {
    for (const sim of saved) localStorage.setItem(prefix + sim.id, JSON.stringify(sim))
  }, { prefix, saved })
  await page.goto('/mi-carrera/trayectoria')
  await page.getByText('Simulaciones', { exact: true }).click()
  const options = page.locator('.progress-chart-options label')
  await expect(options).toHaveText(['Primera', 'Segunda · Desactualizada'])
  await page.getByRole('checkbox', { name: 'Primera' }).check()
  const chart = page.getByRole('group', { name: /Materias aprobadas acumuladas/ })
  const curve = chart.locator('polyline').nth(1)
  const points = await curve.getAttribute('points')
  grade = 81
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(options).toHaveText(['Segunda', 'Primera · Desactualizada'])
  const first = page.getByRole('checkbox', { name: /Primera/ })
  await expect(first).toBeChecked()
  await expect(curve).toHaveAttribute('stroke', '#0f7b5f')
  await expect(curve).toHaveAttribute('points', points!)
  await chart.getByRole('button', { name: /Primera · Semestre 1/ }).focus()
  await expect(page.getByRole('tooltip')).toContainText('2 acreditadas · Pendientes no disponibles')
  await expect(page.getByRole('tooltip')).toContainText('Avance sin porcentaje')
  await first.uncheck()
  await expect(page.getByText('Tus datos académicos han cambiado. Te recomendamos revisar esta simulación')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Ver simulaciones' })).toHaveAttribute('href', '/mi-carrera/simulaciones')
  expect(await page.evaluate(key => localStorage.getItem(key), prefix + saved[0].id)).toBe(JSON.stringify(saved[0]))

  active = { ...context, codigo: '00202', carrera: 'Otra carrera', id_malla: 2 }
  await page.reload()
  await expect(page.getByText('Crea una simulación para comparar tu trayectoria.')).toBeVisible()
  await expect(page.getByRole('checkbox')).toHaveCount(0)
})
