import { emptyHome } from '../fixtures/home'
import { expect, test } from '@playwright/test'

const algoritmica = { id: 4, nombre: 'Algorítmica II', area: 'Ciencia informática' }
const fisica = { id: 7, nombre: 'Física I', area: 'Ciencias exactas' }
const posts = [
  { id: 3, titulo: 'Apuntes para el parcial 2 de algorítmica con el ing Quispe.', contenido: 'Les comparto este drive con ejercicios que daba el Ing. Quispe en sus prácticas.',
    materia: algoritmica, autor: 'Katrina Leigue Mansilla', fecha: '2026-11-25T18:55:00Z' },
  { id: 2, titulo: 'Ejercicios de física', contenido: 'Resueltos del primer parcial.',
    materia: fisica, autor: 'Sofia Arduz Rengel', fecha: '2026-11-20T15:00:00Z' },
]

test('crea una publicación, valida campos y permite volver o cancelar', async ({ page }) => {
  const context = { codigo: '00201', carrera: 'Sistemas', id_malla: 1, malla: 'Malla A' }
  await page.route('**/api/v1/auth/**', route => route.fulfill({ json: {
    usuario: { id: 10, nombre: 'Demo' }, access: 'solo-prueba', expires_at: Date.now() / 1000 + 900,
    contexto: context, codigos: [context],
  } }))
  await page.route('**/api/v1/forum/courses/', route => route.fulfill({ json: [fisica] }))
  const created: typeof posts = []
  await page.route('**/api/v1/forum/posts/', route => {
    if (route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ materia: 7, titulo: 'Duda de ejemplo', contenido: 'Mi pregunta' })
      created.push({ id: 90, titulo: 'Duda de ejemplo', contenido: 'Mi pregunta', materia: fisica, autor: 'Demo', fecha: '2026-12-12T15:00:00Z' })
      return route.fulfill({ status: 201, json: created[0] })
    }
    return route.fulfill({ json: created })
  })
  await page.goto('/foro')
  await page.getByRole('link', { name: '＋ Crear' }).click()
  await expect(page.getByRole('heading', { name: 'Crear publicación' })).toBeVisible()
  await page.getByRole('link', { name: 'Volver al foro' }).click()
  await page.getByRole('link', { name: '＋ Crear' }).click()
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await page.getByRole('link', { name: '＋ Crear' }).click()
  const publish = page.getByRole('button', { name: 'Publicar', exact: true })
  await expect(publish).toBeDisabled()
  await page.getByLabel('Materia *').selectOption('7')
  await page.getByLabel('Título *').fill('Duda de ejemplo')
  await page.getByLabel('Contenido *').fill('   ')
  await expect(publish).toBeDisabled()
  await page.getByLabel('Contenido *').fill('Mi pregunta')
  await publish.click()
  await expect(page).toHaveURL(/\/foro$/)
  await expect(page.getByRole('status')).toContainText('Publicación creada correctamente.')
  await expect(page.locator('.forum-card')).toContainText('Duda de ejemplo')
  await expect(page.locator('.forum-card')).toContainText('Física I')
})

test('muestra el foro, filtra por materia y abre una publicación con sus comentarios', async ({ page }) => {
  const context = { codigo: '00201', carrera: 'Sistemas', id_malla: 1, malla: 'Malla A' }
  await page.route('**/api/v1/auth/**', route => route.fulfill({ json: {
    usuario: { id: 10, nombre: 'Demo' }, access: 'solo-prueba', expires_at: Date.now() / 1000 + 900,
    contexto: context, codigos: [context],
  } }))
  const searches: string[] = []
  await page.route('**/api/v1/forum/posts/?**', route => {
    const course = new URL(route.request().url()).searchParams.get('materia') ?? ''
    searches.push(course)
    return route.fulfill({ json: posts.filter(post => post.materia.nombre.toLowerCase().includes('algor')) })
  })
  await page.route('**/api/v1/forum/posts/', route => route.fulfill({ json: posts }))
  await page.route('**/api/v1/forum/posts/3/', route => route.fulfill({ json: { ...posts[0], comentarios: [
    { id: 1, contenido: 'Fue un material muy útil, gracias!', autor: 'Andrea Trujillo Antezana', fecha: '2026-11-26T12:00:00Z', responde_a: null },
    { id: 2, contenido: 'De nada', autor: 'Katrina Leigue Mansilla', fecha: '2026-11-26T13:00:00Z', responde_a: 'Andrea Trujillo Antezana' },
  ] } }))

  await page.route('**/home/summary/', route => route.fulfill({ json: emptyHome(context) }))
  await page.goto('/inicio')
  await page.getByRole('link', { name: 'Foro', exact: true }).click()
  const cards = page.locator('.forum-card')
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toContainText('Katrina Leigue Mansilla')
  await expect(cards.first()).toContainText('Algorítmica II')
  await expect(cards.first()).toContainText('Les comparto este drive')
  await expect(cards.first()).toContainText('Publicado el 25 de noviembre de 2026')

  await page.getByLabel('Buscar por materia').fill('algoritmica')
  await expect(cards).toHaveCount(1)
  expect(searches).toContain('algoritmica')

  await page.getByRole('link', { name: /Abrir la publicación/ }).click()
  await expect(page).toHaveURL(/\/foro\/3$/)
  await expect(page.getByRole('heading', { name: /Apuntes para el parcial 2/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Comentarios (2)' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mis comentarios', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Comentar', exact: true })).toHaveCount(0)
  const editor = page.getByRole('textbox', { name: 'Añade un comentario' })
  await editor.click()
  await expect(page.getByRole('button', { name: 'Comentar', exact: true })).toBeDisabled()
  await editor.fill('   ')
  await expect(page.getByRole('button', { name: 'Comentar', exact: true })).toBeDisabled()
  await editor.fill('Mi comentario')
  await expect(page.getByRole('button', { name: 'Comentar', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(editor).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Comentar', exact: true })).toHaveCount(0)
})
