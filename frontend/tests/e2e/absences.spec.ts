import { expect, test, type Page } from '@playwright/test'

const context = { codigo: '00201', carrera: 'Sistemas', id_malla: 1, malla: 'Malla A' }
const course = { id: 512, materia_id: 98, codigo: 'FIS101', nombre: 'Física I', creditos: 4, area: { id: 2, nombre: 'Ciencias exactas' } }
const attempt = (total: number) => ({
  id: 902, numero: 1, estado_registrado: 'cursado',
  periodo: { id: 12, nombre: 'SEGUNDO2026', inicio: '2026-07-13', fin: '2026-12-31' },
  calificacion: { notas: { parcial_1: 70, parcial_2: null, examen_final: null, final: null },
    faltas: { parcial_1: 1, parcial_2: total - 1, examen_final: null, total } },
})

async function mockApi(page: Page, total: number) {
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname.slice('/api/v1'.length)
    if (path.startsWith('/auth/')) return route.fulfill({ json: {
      usuario: { id: 10, nombre: 'Demo' }, access: 'solo-prueba', expires_at: Date.now() / 1000 + 900,
      contexto: context, codigos: [context],
    } })
    if (path === '/curriculum/active/') return route.fulfill({ json: {
      carrera: { id: 1, nombre: 'Sistemas' }, malla: { id: 1, nombre: 'Malla A', version: 1, pdf: null },
      semestres: [{ id: 1, numero: 1, materias: [course] }], prerrequisitos: [],
    } })
    if (path === `/curriculum/active/courses/${course.id}/`) return route.fulfill({ json: {
      id: course.id, materia_id: course.materia_id, codigo: course.codigo, nombre: course.nombre, creditos: 4,
      semestre_original: 1, descripcion: null, prerrequisitos: [], sucesoras: [],
      estado_resumen: { valor: 'cursado', origen: 'ultimo_intento_cronologico', inscripcion_id: 902 },
      intentos: [attempt(total)],
    } })
    if (path === '/notifications/') return route.fulfill({ json: [
      { id: 'faltas-902', tipo: 'alerta_faltas', titulo: 'Faltas en Física I',
        mensaje: 'Llevas 3 de 4 faltas permitidas: te queda 1 antes del límite.', materia: 'Física I', fecha: '2026-12-12', dias: null },
    ] })
    return route.fulfill({ json: {} })
  })
}

test('el detalle muestra faltas por parcial, total y el límite de una falta por crédito', async ({ page }) => {
  await mockApi(page, 3)
  await page.goto('/mi-carrera')
  await page.getByRole('button', { name: `${course.nombre}, código ${course.codigo}. Seleccionar materia.` }).click()
  const dialog = page.getByRole('dialog', { name: course.nombre })
  const absences = dialog.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Faltas' }) }).getByRole('cell')
  await expect(absences).toHaveText(['1', '2', '—Sin dato'])
  await expect(dialog.locator('.absence-total')).toHaveText('Faltas totales3')
  await expect(dialog.locator('.absence-limit')).toHaveText('Límite de faltas: 4 (una por crédito) · Te queda 1 falta antes del límite.')
  await expect(dialog.locator('.absence-limit')).toHaveClass(/is-proximo/)
})

test('supera el límite: lo informa sin cambiar la nota ni el estado', async ({ page }) => {
  await mockApi(page, 6)
  await page.goto('/mi-carrera')
  await page.getByRole('button', { name: `${course.nombre}, código ${course.codigo}. Seleccionar materia.` }).click()
  const dialog = page.getByRole('dialog', { name: course.nombre })
  await expect(dialog.locator('.absence-limit')).toContainText('Superaste el límite por 2.')
  await expect(dialog.locator('.course-detail-status')).toHaveText('Estado · cursado')

  await page.goto('/notificaciones')
  const alert = page.getByRole('listitem').filter({ hasText: 'Faltas en Física I' })
  await expect(alert).toContainText('Alerta de faltas')
  await expect(alert).toContainText('te queda 1 antes del límite')
})
