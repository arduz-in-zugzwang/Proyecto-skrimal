import { emptyHome } from '../fixtures/home'
import { expect, test } from '@playwright/test'

test('la campana abre las notificaciones con su tipo y contenido', async ({ page }) => {
  const context = { codigo: '00201', carrera: 'Sistemas', id_malla: 1, malla: 'Malla A' }
  await page.route('**/api/v1/auth/**', route => route.fulfill({ json: {
    usuario: { id: 10, nombre: 'Demo' }, access: 'solo-prueba', expires_at: Date.now() / 1000 + 900,
    contexto: context, codigos: [context],
  } }))
  await page.route('**/api/v1/notifications/', route => route.fulfill({ json: [
    { id: 'recordatorio-1', tipo: 'recordatorio_examen', titulo: 'Parcial 2 de Física I', mensaje: '',
      materia: 'Física I', fecha: '2026-12-14', dias: 1 },
    { id: 'anuncio-2', tipo: 'anuncio_materia', titulo: 'Cambio de aula', mensaje: 'Aula 204 del bloque C.',
      materia: 'Física I', fecha: '2026-12-12', dias: null },
    { id: 'anuncio-1', tipo: 'general', titulo: 'SKRIMAL en mantenimiento',
      mensaje: 'SKRIMAL se encontrará en mantenimiento a partir del 25 de noviembre. El acceso no estará disponible.',
      materia: null, fecha: '2026-12-10', dias: null },
  ] }))

  await page.route('**/home/summary/', route => route.fulfill({ json: emptyHome(context) }))
  await page.goto('/inicio')
  await page.getByRole('link', { name: 'Notificaciones' }).click()
  await expect(page).toHaveURL(/\/notificaciones$/)

  const cards = page.getByRole('list', { name: 'Notificaciones' }).getByRole('listitem')
  await expect(cards).toHaveCount(3)
  await expect(cards.nth(0)).toContainText('Recordatorio de evaluación')
  await expect(cards.nth(0)).toContainText('Parcial 2 de Física I')
  await expect(cards.nth(0)).toContainText('Es mañana: lunes, 14 de diciembre.')
  await expect(cards.nth(1)).toContainText('Anuncio de materia · Física I')
  await expect(cards.nth(1)).toContainText('Aula 204 del bloque C.')
  await expect(cards.nth(2)).toContainText('Anuncio general')

  const toggle = page.getByRole('button', { name: 'Ver completo «SKRIMAL en mantenimiento»' })
  await toggle.click()
  await expect(page.getByRole('button', { name: 'Contraer «SKRIMAL en mantenimiento»' })).toHaveAttribute('aria-expanded', 'true')
  await expect(cards.nth(2)).toContainText('El acceso no estará disponible.')
})

test('sin notificaciones muestra un mensaje', async ({ page }) => {
  const context = { codigo: '00201', carrera: 'Sistemas', id_malla: 1, malla: 'Malla A' }
  await page.route('**/api/v1/auth/**', route => route.fulfill({ json: {
    usuario: { id: 10, nombre: 'Demo' }, access: 'solo-prueba', expires_at: Date.now() / 1000 + 900,
    contexto: context, codigos: [context],
  } }))
  await page.route('**/api/v1/notifications/', route => route.fulfill({ json: [] }))
  await page.goto('/notificaciones')
  await expect(page.getByText('No tienes notificaciones por ahora.')).toBeVisible()
})
