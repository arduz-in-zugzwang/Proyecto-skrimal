import { expect, test } from '@playwright/test'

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
  let performance = {
    semestres: [semester(1, '2025-I', ['PRIMERO2025'], 86.75, 2), semester(2, '2025-II', ['SEGUNDO2025', 'VERANO2026'], 79.87, 3)],
    actual: semester(3, '2026-I', ['PRIMERO2026'], null, 3, 2, true),
    acumulado: { promedio: 84.78, creditos: 40, materias: 3 },
  }
  await page.route('**/api/v1/academic-records/performance/active/', route => route.fulfill({ json: performance }))
  await page.route('**/api/v1/academic-records/grades/active/', route => route.fulfill({ json: { 1: final(80), 2: final(90), 3: final(70) } }))

  // Una simulación con 3 materias pendientes en los semestres 3 y 4 de la malla.
  const id = '7a2c1f3e-5b6d-4e8f-9a0b-1c2d3e4f5a6b'
  const course = (courseId: number, semesterNumber: number) => ({ id: courseId, code: `M${courseId}`, name: `M${courseId}`, area: 'A',
    credits: 4, semester: semesterNumber, originalSemester: semesterNumber, official: null, hypothetical: null })
  const simulation = { id, name: 'Simulación A', createdAt: '2026-12-01T00:00:00Z', semesters: [1, 2, 3, 4],
    courses: [course(1, 1), course(2, 1), course(3, 2), course(4, 3), course(5, 4), course(6, 4)] }
  const key = 'skrimal:simulations:v1:' + JSON.stringify([10, context.codigo, context.carrera]) + ':' + id
  await page.addInitScript(([storageKey, value]) => window.localStorage.setItem(storageKey, value), [key, JSON.stringify(simulation)])

  await page.goto('/mi-carrera')
  await page.getByRole('link', { name: 'Ver mi trayectoria' }).click()
  await expect(page).toHaveURL(/\/mi-carrera\/trayectoria$/)
  await expect(page.getByRole('heading', { name: 'Mi Trayectoria' })).toBeVisible()

  const stat = (title: string) => page.locator('.performance-stat', { has: page.getByRole('heading', { name: title }) })
  await expect(stat('Promedio de 1ro semestre')).toContainText('86.8')
  await expect(stat('Promedio de 2do semestre')).toContainText('79.9')
  // PB-19: cada promedio con su periodo, en orden; el periodo con notas faltantes no se calcula.
  await expect(stat('Promedio de 1ro semestre')).toContainText('PRIMERO2025')
  await expect(stat('Promedio de 2do semestre')).toContainText('SEGUNDO2025 + VERANO2026')
  await expect(stat('Promedio semestre actual(3er)')).toContainText('—')
  await expect(stat('Promedio semestre actual(3er)')).toContainText('Pendiente: faltan 2 notas finales')
  await expect(page.locator('.performance-stat input, .performance-stat [contenteditable]')).toHaveCount(0)
  await expect(stat('Promedio de todos los semestres acumulados')).toContainText('84.8')

  // Oficial: 2025-I 2, 2025-II 3. Simulación: desde 2025-II (3) -> 2026-I +1 = 4 -> 2026-II +2 = 6.
  const chart = page.getByRole('img', { name: /Materias aprobadas acumuladas/ })
  await expect(chart).toHaveAccessibleName(/Avance oficial: 2025-I 2, 2025-II 3\. Simulación A: 2025-II 3, 2026-I 4, 2026-II 6/)
  await expect(page.locator('.progress-chart-legend')).toContainText('Avance oficial')
  await expect(page.locator('.progress-chart-legend')).toContainText('Simulación A')

  // Al sincronizar nuevas notas, los resultados se actualizan al volver a la pestaña.
  performance = { ...performance, acumulado: { ...performance.acumulado, promedio: 88 } }
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await expect(stat('Promedio de todos los semestres acumulados')).toContainText('88.0')
})
