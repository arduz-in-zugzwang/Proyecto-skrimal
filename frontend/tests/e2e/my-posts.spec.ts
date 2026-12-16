import { expect, test } from '@playwright/test'

const course = { id: 4, nombre: 'Algorítmica II', area: 'Ciencia informática' }
const replacement = { id: 7, nombre: 'Física I', area: 'Ciencias exactas' }
const electronica = { id: 8, nombre: 'Electrónica I', area: 'Ingeniería' }
const initial = { id: 31, titulo: 'Título inicial válido', contenido: 'Contenido inicial para la publicación.', materia: course, autor: 'Estudiante Demo', fecha: '2026-11-25T18:55:00Z' }
const otherCodePost = { id: 32, titulo: 'Publicación del segundo código', contenido: 'Contenido de la misma cuenta desde el otro código académico.', materia: electronica, autor: 'Estudiante Demo', fecha: '2026-12-01T12:00:00Z' }
const otherAccountPost = { id: 33, titulo: 'Publicación de otra cuenta', contenido: 'Contenido que no pertenece a la cuenta anterior.', materia: replacement, autor: 'Otra Persona', fecha: '2026-12-02T12:00:00Z' }

async function mockApp(page: import('@playwright/test').Page, options: { holdSecondCode?: boolean } = {}) {
  let code = '00201'
  let post = { ...initial }
  let deleted = false
  let releaseSecond: (() => void) | undefined
  const secondGate = new Promise<void>(resolve => { releaseSecond = resolve })
  const requests: { method: string; url: string; body: unknown }[] = []
  const contextFor = (value: string) => value === '00203'
    ? { codigo: value, carrera: 'Otra carrera', id_malla: 3, malla: 'Malla demo' }
    : { codigo: value, carrera: value === '00202' ? 'Electrónica' : 'Sistemas', id_malla: value === '00202' ? 2 : 1, malla: 'Malla demo' }
  const sessionFor = (value: string) => ({ usuario: { id: value === '00203' ? 11 : 10, nombre: 'Demo' },
    access: 'access-' + value, expires_at: Date.now() / 1000 + 900, contexto: contextFor(value), codigos: [] })
  await page.route('**/api/v1/auth/**', async route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/csrf/')) return route.fulfill({ json: { csrfToken: 'demo' } })
    if (path.endsWith('/logout/')) return route.fulfill({ status: 204 })
    if (path.endsWith('/login/') || path.endsWith('/active-code/')) {
      code = route.request().postDataJSON().codigo
    }
    return route.fulfill({ json: sessionFor(code) })
  })
  await page.route('**/api/v1/student-codes/', route => route.fulfill({ json: { codigos: [
    { codigo: '00201', carrera: 'Sistemas', id_malla: 1, malla: 'Malla demo' },
    { codigo: '00202', carrera: 'Electrónica', id_malla: 2, malla: 'Malla demo' },
  ] } }))
  await page.route('**/api/v1/forum/courses/', route => route.fulfill({ json: [course, replacement] }))
  await page.route('**/api/v1/forum/posts/mine/', async route => {
    if (options.holdSecondCode && code === '00202') await secondGate
    return route.fulfill({ json: deleted ? [] : code === '00203' ? [otherAccountPost] : code === '00202' ? [otherCodePost] : [post] })
  })
  await page.route('**/api/v1/forum/posts/?**', route => route.fulfill({ json: deleted ? [] : [post] }))
  await page.route('**/api/v1/forum/posts/', async route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: deleted ? [] : [post] })
    return route.fulfill({ status: 201, json: post })
  })
  await page.route('**/api/v1/forum/posts/31/', async route => {
    const request = route.request()
    const body = request.method() === 'PATCH' ? request.postDataJSON() : null
    requests.push({ method: request.method(), url: request.url(), body })
    if (request.method() === 'PATCH') {
      post = { ...post, ...body, materia: body.materia === 7 ? replacement : post.materia }
      return route.fulfill({ json: post })
    }
    if (request.method() === 'DELETE') {
      deleted = true
      return route.fulfill({ status: 204, body: '' })
    }
    if (deleted) return route.fulfill({ status: 404, json: { detail: 'No disponible' } })
    return route.fulfill({ json: { ...post, comentarios: [] } })
  })
  return { requests, releaseSecond: () => releaseSecond?.() }
}

test('abre el perfil y sus tarjetas y permite editar o cancelar', async ({ page }) => {
  const { requests } = await mockApp(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/inicio')
  await page.getByRole('button', { name: 'Abrir menú de perfil' }).click()
  await page.getByRole('link', { name: 'Mis publicaciones' }).click()
  await expect(page).toHaveURL('/perfil/mis-publicaciones')
  await expect(page.getByRole('heading', { name: 'Mis publicaciones' })).toBeVisible()
  const card = page.locator('.my-post-card')
  await expect(card).toContainText('Algorítmica II')
  await expect(card.locator('.forum-excerpt')).toHaveCSS('-webkit-line-clamp', '2')
  await expect(page.getByRole('link', { name: /Abrir publicación/ })).toBeVisible()
  await page.getByRole('button', { name: 'Acciones de Título inicial válido' }).click()
  await page.getByRole('menuitem', { name: 'Editar' }).click()
  await expect(page.getByLabel('Título *')).toHaveValue('Título inicial válido')
  await expect(page.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  await page.getByLabel('Título *').fill('Título actualizado válido')
  await expect(page.getByRole('button', { name: 'Guardar' })).toBeEnabled()
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByRole('heading', { name: 'Mis publicaciones' })).toBeVisible()
  await page.getByRole('button', { name: 'Acciones de Título inicial válido' }).click()
  await page.getByRole('menuitem', { name: 'Editar' }).click()
  await page.getByLabel('Título *').fill('Título actualizado válido')
  await page.getByLabel('Materia *').selectOption('7')
  await page.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.locator('.my-post-card')).toContainText('Título actualizado válido')
  expect(requests.find(request => request.method === 'PATCH')?.body).toEqual({ titulo: 'Título actualizado válido', materia: 7 })
})

test('confirma eliminación y expulsa el post de los listados y el detalle', async ({ page }) => {
  const { requests } = await mockApp(page)
  await page.goto('/perfil/mis-publicaciones')
  await page.getByRole('button', { name: 'Acciones de Título inicial válido' }).click()
  await page.getByRole('menuitem', { name: 'Eliminar' }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.locator('.my-post-card')).toHaveCount(1)
  await page.getByRole('button', { name: 'Acciones de Título inicial válido' }).click()
  await page.getByRole('menuitem', { name: 'Eliminar' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Eliminar' }).click()
  await expect(page.getByText('Todavía no tienes publicaciones.')).toBeVisible()
  expect(requests.some(request => request.method === 'DELETE')).toBeTruthy()
  await page.goto('/foro')
  await expect(page.locator('.forum-card')).toHaveCount(0)
  await page.goto('/foro/31')
  await expect(page.getByRole('alert')).toBeVisible()
})

test('mantiene los títulos nulos y la materia histórica al editar', async ({ page }) => {
  const { requests } = await mockApp(page)
  await page.goto('/perfil/mis-publicaciones')
  await page.route('**/api/v1/forum/posts/mine/', route => route.fulfill({ json: [{ ...initial, titulo: null, materia: { ...course, id: 99 } }] }))
  await page.reload()
  await expect(page.getByLabel('Título *')).toHaveCount(0)
  await page.getByRole('button', { name: 'Acciones de sin título' }).click()
  await page.getByRole('menuitem', { name: 'Editar' }).click()
  await expect(page.getByLabel('Título *')).toHaveValue('')
  await page.getByLabel('Contenido *').fill('Contenido cambiado y válido')
  await page.getByRole('button', { name: 'Guardar' }).click()
  expect(requests.find(request => request.method === 'PATCH')?.body).toEqual({ contenido: 'Contenido cambiado y válido' })
})

test('separa Mis publicaciones por el código académico activo', async ({ page }) => {
  await mockApp(page)
  await page.goto('/perfil/mis-publicaciones')
  await expect(page.getByText('Título inicial válido')).toBeVisible()
  await page.getByRole('button', { name: 'Abrir menú de perfil' }).click()
  await page.getByRole('link', { name: 'Cambiar de carrera' }).click()
  await page.getByRole('button', { name: /Electrónica/ }).click()
  await expect(page).toHaveURL('/inicio')
  await page.getByRole('button', { name: 'Abrir menú de perfil' }).click()
  await page.getByRole('link', { name: 'Mis publicaciones' }).click()
  await expect(page.getByText('Publicación del segundo código')).toBeVisible()
  await expect(page.getByText('Título inicial válido')).toHaveCount(0)
  await expect(page.getByText('Publicación de otra cuenta')).toHaveCount(0)
})

test('no muestra publicaciones del código anterior mientras carga el nuevo contexto', async ({ page }) => {
  const { releaseSecond } = await mockApp(page, { holdSecondCode: true })
  await page.goto('/perfil/mis-publicaciones')
  await expect(page.getByText('Título inicial válido')).toBeVisible()
  await page.getByRole('button', { name: 'Abrir menú de perfil' }).click()
  await page.getByRole('link', { name: 'Cambiar de carrera' }).click()
  await page.getByRole('button', { name: /Electrónica/ }).click()
  await expect(page).toHaveURL('/inicio')
  await page.getByRole('button', { name: 'Abrir menú de perfil' }).click()
  await page.getByRole('link', { name: 'Mis publicaciones' }).click()
  await expect(page.getByText('Cargando publicaciones…')).toBeVisible()
  await expect(page.getByText('Título inicial válido')).toHaveCount(0)
  releaseSecond()
  await expect(page.getByText('Publicación del segundo código')).toBeVisible()
})

test('aísla las publicaciones por cuenta', async ({ page }) => {
  await mockApp(page)
  await page.goto('/perfil/mis-publicaciones')
  await expect(page.getByText('Título inicial válido')).toBeVisible()
  await page.getByRole('button', { name: 'Abrir menú de perfil' }).click()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page).toHaveURL(/acceso$/)
  await page.getByLabel('Código de estudiante').fill('00203')
  await page.getByLabel('Contraseña', { exact: true }).fill('Clave-demo')
  await page.getByRole('button', { name: 'Acceder' }).click()
  await expect(page).toHaveURL(/inicio$/)
  await page.getByRole('button', { name: 'Abrir menú de perfil' }).click()
  await page.getByRole('link', { name: 'Mis publicaciones' }).click()
  await expect(page.getByText('Publicación de otra cuenta')).toBeVisible()
  await expect(page.getByText('Título inicial válido')).toHaveCount(0)
})

test('separa el chip del menú y mantiene legibles sus opciones', async ({ page }) => {
  await mockApp(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/perfil/mis-publicaciones')
  const tag = page.locator('.my-post-card .forum-course-tag').first()
  const toggle = page.locator('.my-post-card .my-post-actions-toggle').first()
  const [tagBox, toggleBox] = await Promise.all([tag.boundingBox(), toggle.boundingBox()])
  expect(tagBox).not.toBeNull()
  expect(toggleBox).not.toBeNull()
  expect(tagBox!.x + tagBox!.width).toBeLessThanOrEqual(toggleBox!.x - 8)
  await toggle.click()
  const edit = page.getByRole('menuitem', { name: 'Editar' })
  await expect(edit).toHaveCSS('color', 'rgb(23, 23, 23)')
  await expect(edit).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(page.getByRole('menuitem', { name: 'Eliminar' })).toHaveCSS('color', 'rgb(23, 23, 23)')
})
