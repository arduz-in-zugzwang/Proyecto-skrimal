import { expect, test, type Page } from '@playwright/test'
import { emptyHome } from '../fixtures/home'
import type { HomeSummary } from '../../src/types/home'

const codes = [
  { codigo: '00201', carrera: 'Sistemas', id_malla: 1, malla: 'Malla A' },
  { codigo: '00202', carrera: 'Inteligencia Artificial', id_malla: 2, malla: 'Malla B' },
]
const subject = { id: 410, materia_id: 37, codigo: 'MAT102', nombre: 'Análisis II',
  creditos: 4, area: { id: 5, nombre: 'Ciencias exactas' } }
const evaluations = [0, 1, 4].map((dias, index) => ({ id: index + 1, dias, parcial: index + 1,
  materia: subject.nombre, fecha: '2026-12-' + (15 + dias) }))
const summary: HomeSummary = {
  ...emptyHome(codes[0]),
  periodo: { id: 20, nombre: 'SEGUNDO2026', etiqueta: '2026-II', inicio: '2026-07-01', fin: '2026-12-31' },
  materias: [subject], evaluaciones: evaluations, recordatorios: [evaluations[1]],
  publicaciones: [1, 2, 3].map(id => ({
    id, titulo: 'Práctica ' + id, autor: 'Andrea', fecha: '2026-12-15T12:30:00Z',
    contenido: 'Compartimos los ejercicios del parcial para repasar en grupo. '.repeat(6),
    materia: { id: subject.materia_id, nombre: subject.nombre, area: subject.area.nombre },
  })),
  promedio: { promedio: 85, creditos: 8, materias: 2 },
  progreso: { acreditadas: 4, total_materias: 48, pendientes_malla: 44, porcentaje: 8.33 },
}

async function session(page: Page) {
  let selected = 0
  await page.route('**/api/v1/auth/**', route => {
    const url = route.request().url()
    if (url.endsWith('/csrf/')) return route.fulfill({ json: { csrfToken: 'demo' } })
    if (url.endsWith('/active-code/')) selected = codes.findIndex(code => code.codigo === route.request().postDataJSON().codigo)
    return route.fulfill({ json: {
      usuario: { id: 10, nombre: 'Demo' }, access: 'test-' + selected, expires_at: Date.now() / 1000 + 900,
      contexto: codes[selected], codigos: codes,
    } })
  })
  await page.route('**/student-codes/', route => route.fulfill({ json: { codigos: codes } }))
}

test('muestra el resumen, el detalle curricular y las publicaciones en escritorio y móvil', async ({ page }) => {
  await session(page)
  await page.route('**/api/v1/home/summary/', route => {
    expect(route.request().headers().authorization).toBe('Bearer test-0')
    return route.fulfill({ json: summary })
  })
  await page.route('**/curriculum/active/courses/410/', route => route.fulfill({ json: {
    ...subject, semestre_original: 2, descripcion: 'Detalle de Análisis', prerrequisitos: [],
    sucesoras: [], estado_resumen: null, intentos: [],
  } }))
  await page.route('**/forum/posts/1/', route => route.fulfill({ json: { ...summary.publicaciones[0], comentarios: [] } }))
  await page.goto('/inicio')
  await expect(page.getByRole('heading', { name: /Materias actuales 2026-II/ })).toBeVisible()
  const card = page.getByRole('button', { name: /Análisis II/ })
  await expect(card).toHaveCSS('background-color', 'rgb(255, 241, 118)')
  await card.click()
  await expect(page.getByRole('dialog').getByText('Detalle de Análisis')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(card).toBeFocused()
  await expect(page.locator('.home-metrics')).toContainText('4 de 48')
  expect(await page.locator('.home-upcoming time').evaluateAll(times => times.map(t => t.getAttribute('datetime'))))
    .toEqual(evaluations.map(event => event.fecha))
  await expect(page.locator('.home-reminders li')).toHaveCount(1)
  await expect(page.locator('.home-reminders')).toContainText('Parcial 2')
  await expect(page.locator('.forum-card')).toHaveCount(3)
  await expect(page.locator('.forum-card').first()).toContainText('Andrea')
  await expect(page.locator('.forum-excerpt').first()).toHaveCSS('-webkit-line-clamp', '2')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('link', { name: 'Abrir la publicación «Práctica 1»' }).click()
  await expect(page).toHaveURL(/\/foro\/1$/)
  await expect(page.getByRole('heading', { name: 'Práctica 1' })).toBeVisible()
})

test('actualiza al recuperar foco, volver al Inicio y cambiar de código', async ({ page }) => {
  await session(page)
  let average = 85
  await page.route('**/api/v1/home/summary/', route => route.fulfill({ json:
    route.request().headers().authorization === 'Bearer test-1' ? emptyHome(codes[1]) : {
      ...summary, promedio: { ...summary.promedio, promedio: average },
    },
  }))
  await page.route('**/api/v1/notifications/', route => route.fulfill({ json: [] }))
  await page.goto('/inicio')
  const metrics = page.locator('.home-metrics')
  await expect(metrics).toContainText('85.0')
  average = 89
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(metrics).toContainText('89.0')
  await page.getByRole('link', { name: 'Notificaciones' }).click()
  average = 93
  await page.getByRole('link', { name: 'SKRIMAL' }).click()
  await expect(metrics).toContainText('93.0')
  await page.getByRole('button', { name: 'Abrir menú de perfil' }).click()
  await page.getByRole('link', { name: 'Cambiar de carrera' }).click()
  await page.getByRole('button', { name: /Inteligencia Artificial/ }).click()
  await expect(page.getByText('No tienes evaluaciones próximas registradas.')).toBeVisible()
  await expect(page.getByText('No hay un período académico vigente.')).toBeVisible()
  await expect(page.getByText('No tienes evaluaciones para mañana.')).toBeVisible()
  await expect(metrics).toContainText('Sin notas oficiales')
  await expect(page.locator('.home-page')).toContainText('00202')
  await expect(page.getByText('Análisis II')).toHaveCount(0)
  await expect(page.locator('.forum-card')).toHaveCount(0)
})

test('distingue carga, respuesta inválida y reintento', async ({ page }) => {
  await session(page)
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  let valid = false
  await page.route('**/api/v1/home/summary/', async route => {
    await pending
    await route.fulfill({ json: valid ? summary : { periodo: null } })
  })
  await page.goto('/inicio')
  await expect(page.getByText('Cargando tu resumen académico…')).toBeVisible()
  release()
  await expect(page.getByRole('alert')).toBeVisible()
  valid = true
  await page.getByRole('button', { name: 'Reintentar' }).click()
  await expect(page.getByRole('button', { name: /Análisis II/ })).toBeVisible()
})
