import { expect, test } from '@playwright/test'

const algoritmica = { id: 4, nombre: 'Algorítmica II', area: 'Ciencia informática' }
const fisica = { id: 7, nombre: 'Física I', area: 'Ciencias exactas' }
const posts = [
  { id: 3, titulo: 'Apuntes para el parcial 2 de algorítmica con el ing Quispe.', contenido: 'Les comparto este drive con ejercicios que daba el Ing. Quispe en sus prácticas.',
    materia: algoritmica, autor: 'Katrina Leigue Mansilla', fecha: '2026-11-25T18:55:00Z' },
  { id: 2, titulo: 'Ejercicios de física', contenido: 'Resueltos del primer parcial.',
    materia: fisica, autor: 'Sofia Arduz Rengel', fecha: '2026-11-20T15:00:00Z' },
]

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
  await expect(page.getByText('Respuesta a Andrea Trujillo Antezana')).toBeVisible()
})
