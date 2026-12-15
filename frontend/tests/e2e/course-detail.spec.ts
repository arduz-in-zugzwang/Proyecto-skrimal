import { emptyHome } from '../fixtures/home'
import { expect, test, type Page, type Route } from '@playwright/test'
import type { CourseDetail, CurriculumCourse } from '../../src/types/curriculum'

const contexts = [
  { codigo: '00101', carrera: 'Carrera A', id_malla: 1, malla: 'Malla A' },
  { codigo: '00102', carrera: 'Carrera B', id_malla: 2, malla: 'Malla B' },
]
const first: CurriculumCourse = {
  id: 410, materia_id: 37, codigo: 'DEM102', nombre: 'Análisis II', creditos: 0, area: { id: 1, nombre: 'Ciencias exactas' },
}
const second: CurriculumCourse = {
  id: 512, materia_id: 98, codigo: 'LAB201', nombre: 'Laboratorio', creditos: 4, area: { id: 2, nombre: 'Proyectos' },
}
const recent: CourseDetail['intentos'][number] = {
  id: 902, numero: 1, estado_registrado: 'cursado',
  periodo: { id: 12, nombre: 'SEGUNDO2026', inicio: '2026-07-13', fin: '2026-12-11' },
  calificacion: { notas: { parcial_1: 0, parcial_2: null, examen_final: 83, final: 64 },
    faltas: { parcial_1: 2, parcial_2: 0, examen_final: null, total: 2 } },
}
const earlier: typeof recent = {
  id: 903, numero: 2, estado_registrado: 'reprobado',
  periodo: { id: 8, nombre: '2026-I', inicio: '2026-02-01', fin: '2026-06-30' },
  calificacion: { notas: { parcial_1: 21, parcial_2: 38, examen_final: 46, final: 0 },
    faltas: { parcial_1: null, parcial_2: 1, examen_final: 3, total: 4 } },
}
function detail(course: CurriculumCourse, attempts: typeof recent[] = []): CourseDetail {
  const latest = attempts[0]
  return {
    id: course.id, materia_id: course.materia_id, nombre: course.nombre, codigo: course.codigo,
    creditos: course.creditos, semestre_original: 2, descripcion: null, prerrequisitos: [], sucesoras: [],
    estado_resumen: latest ? {
      valor: latest.estado_registrado, origen: 'ultimo_intento_cronologico', inscripcion_id: latest.id,
    } : null,
    intentos: attempts,
  }
}

type DetailHandler = (route: Route, nodeId: number, contextIndex: number, userId: number) => Promise<void>

async function openBoard(page: Page, onDetail: DetailHandler) {
  let contextIndex = 0
  let userId = 10
  let signedIn = true
  const session = () => ({
    usuario: { id: userId, nombre: 'Estudiante ficticio' }, access: `demo-${userId}-${contextIndex}`,
    expires_at: Date.now() / 1000 + 900, contexto: contexts[contextIndex], codigos: contexts,
  })

  await page.route('**/api/v1/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname.endsWith('/grade-scenario/')) {
      expect(request.method()).toBe('GET')
      return route.fulfill({ json: url.searchParams.get('mode') === 'minimum'
        ? { values: [80, 50, 49], average: 60, possible: true }
        : { values: [80, 100, 100], average: 93, possible: true } })
    }
    switch (url.pathname.slice('/api/v1'.length)) {
      case '/home/summary/': return route.fulfill({ json: emptyHome(contexts[contextIndex]) })
      case '/auth/csrf/': return route.fulfill({ json: { csrfToken: 'demo' } })
      case '/auth/active-code/':
        contextIndex = contexts.findIndex(item => item.codigo === request.postDataJSON().codigo)
        return route.fulfill({ json: session() })
      case '/auth/logout/':
        signedIn = false
        return route.fulfill({ status: 204 })
      case '/auth/login/':
        userId = 20
        signedIn = true
        return route.fulfill({ json: session() })
      case '/auth/refresh/':
        return signedIn ? route.fulfill({ json: session() }) : route.fulfill({ status: 401, json: {} })
      case '/student-codes/': return route.fulfill({ json: { codigos: contexts } })
      case '/curriculum/active/':
        return route.fulfill({ json: {
          carrera: { id: contextIndex + 1, nombre: contexts[contextIndex].carrera },
          malla: { id: contextIndex + 1, nombre: contexts[contextIndex].malla, version: 1, pdf: null },
          semestres: Array.from({ length: 8 }, (_, index) => ({
            id: index + 1, numero: index + 1, materias: index === 1 ? [first, second] : [],
          })), prerrequisitos: [],
        } })
    }
    const match = url.pathname.match(/^\/api\/v1\/curriculum\/active\/courses\/(\d+)\/$/)
    if (!match) throw new Error(`Ruta inesperada: ${url.pathname}`)
    expect(request.method()).toBe('GET')
    expect(url.search).toBe('')
    expect(request.headers().authorization).toBe(`Bearer ${session().access}`)
    return onDetail(route, Number(match[1]), contextIndex, userId)
  })
  await page.goto('/mi-carrera')
}

const card = (page: Page, course = first) => page.getByRole('button', { name: `${course.nombre}, código ${course.codigo}. Seleccionar materia.` })
const bg = (element: HTMLElement | SVGElement) => getComputedStyle(element).backgroundColor

test('consulta rápida conserva notas oficiales y descarta escenarios al cerrar', async ({ page }) => {
  const pending = { ...recent, calificacion: {
    notas: { parcial_1: 80, parcial_2: null, examen_final: null, final: null },
    faltas: { parcial_1: 0, parcial_2: null, examen_final: null, total: 0 },
  } }
  await openBoard(page, (route, id) => route.fulfill({ json: id === first.id
    ? detail(first, [pending, earlier]) : detail(second) }))
  await card(page).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Ingresar fechas' })).toBeEnabled()
  await dialog.getByRole('button', { name: 'Simular nota mínima final' }).click()
  const result = dialog.locator('.quick-grade-result')
  await expect(dialog.locator('.simulated-mark')).toContainText('Promedio final simulado: 60')
  await expect(dialog.locator('.simulated-grade')).toHaveText(['50Simulado', '49Simulado'])
  await expect(dialog.locator('.simulated-grade').first()).toHaveCSS('color', 'rgb(7, 84, 163)')
  await expect(result).toContainText('Azul = simulación')
  await dialog.getByRole('button', { name: 'Simular nota máxima final' }).click()
  await expect(dialog.locator('.simulated-mark')).toContainText('Promedio final simulado: 93')
  await expect(dialog.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Notas', exact: true }) }).getByRole('cell')).toHaveText(['80', '100Simulado', '100Simulado'])
  await expect(dialog.locator('.official-mark')).toHaveText('Nota final oficial—Sin dato')
  await expect(dialog.locator('.absence-total')).toHaveText('Faltas totales0')
  await dialog.getByLabel('Período académico').selectOption('903')
  await expect(dialog.getByRole('button', { name: 'Simular nota mínima final' })).toHaveCount(0)
  await dialog.getByLabel('Período académico').selectOption('902')
  await expect(result).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Simular nota máxima final' }).click()
  await dialog.getByRole('button', { name: 'Cerrar detalle de materia' }).click()
  await card(page).click()
  await expect(result).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Cerrar detalle de materia' }).click()
  await card(page, second).click()
  await expect(dialog.getByRole('button', { name: 'Simular nota máxima final' })).toHaveCount(0)
})

test('detalle de la tarjeta, intentos, Parcial 3 y estado general', async ({ page }) => {
  const response = {
    ...detail(first, [recent, earlier]), descripcion: 'Aplicaciones del análisis.',
    prerrequisitos: [{ id: 401, nombre: 'Análisis I', codigo: 'DEM101' }],
    sucesoras: [{ id: 411, nombre: 'Métodos', codigo: 'DEM103' }],
  }
  await openBoard(page, async (route, id) => {
    expect(id).toBe(first.id)
    await route.fulfill({ json: response })
  })
  await card(page).focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: first.nombre })
  const close = dialog.getByRole('button', { name: 'Cerrar detalle de materia' })
  await expect(close).toBeFocused()
  await expect(dialog.getByText(first.codigo, { exact: true })).toBeVisible()
  for (const label of ['0 créditos', 'Semestre original 2', 'Aplicaciones del análisis.',
    'Análisis I (DEM101)', 'Métodos (DEM103)']) await expect(dialog.getByText(label, { exact: true })).toBeVisible()
  const selector = dialog.getByLabel('Período académico')
  await page.keyboard.press('Tab')
  await expect(selector).toBeFocused()
  await expect(selector).toHaveValue('902')
  await expect(selector.locator('option:checked')).toHaveText('SEGUNDO2026 · Intento 1')
  await expect(dialog.getByRole('columnheader')).toHaveText(['Evaluación', 'Parcial 1', 'Parcial 2', 'Parcial 3'])
  const cells = (row: string) => dialog.getByRole('row').filter({ has: page.getByRole('rowheader', { name: row }) }).getByRole('cell')
  await expect(cells('Notas')).toHaveText(['0', '—Sin dato', '83'])
  await expect(cells('Faltas')).toHaveText(['2', '0', '—Sin dato'])
  await expect(dialog.locator('.official-mark')).toHaveText('Nota final oficial64')
  await expect(dialog.locator('.absence-total')).toHaveText('Faltas totales2')
  await selector.selectOption('903')
  await expect(selector.locator('option:checked')).toHaveText('2026-I · Intento 2')
  await expect(dialog.locator('.course-detail-status')).toHaveText('Estado · cursado')
  await expect(dialog.getByText('Estado del intento · reprobado')).toBeVisible()
  await expect(dialog.locator('.official-mark')).toHaveText('Nota final oficial0')
  await expect(dialog.locator('.absence-total')).toHaveText('Faltas totales4')
  await expect(cells('Notas')).toHaveText(['21', '38', '46'])
  await expect(cells('Faltas')).toHaveText(['—Sin dato', '1', '3'])
  await page.keyboard.press('Escape')
  await expect(card(page)).toBeFocused()
  await card(page).press('Space')
  await expect(selector).toHaveValue('902')
  await close.click()
  await expect(card(page)).toBeFocused()
})

test('móvil: colores de dos áreas, tamaño, contraste e historial ausente', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 560 })
  await openBoard(page, (route, id) => route.fulfill({ json: id === first.id ? detail(first, [recent]) :
    detail(second) }))
  const colors: string[] = []
  for (const course of [first, second]) {
    const color = await card(page, course).evaluate(bg)
    colors.push(color)
    await card(page, course).click()
    const dialog = page.getByRole('dialog')
    const history = dialog.getByRole('region', { name: 'Historial académico' })
    await expect(history).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await expect(dialog).toHaveCSS('background-color', color)
    await expect(dialog.getByRole('combobox')).toHaveCount(0)
    const fits = await dialog.evaluate(el => {
      const box = el.getBoundingClientRect()
      return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth &&
        el.scrollWidth <= el.clientWidth
    })
    expect(fits).toBe(true)
    if (course === first) {
      await expect(history.getByText('SEGUNDO2026 · Intento 1')).toBeVisible()
      await expect(history.getByRole('columnheader', { name: 'Parcial 3' })).toBeInViewport()
    } else {
      for (const label of ['Sin historial registrado', 'Sin inscripciones registradas para esta materia.',
        'Descripción no disponible.', 'Sin prerrequisitos.', 'Sin materias sucesoras.']) {
        await expect(dialog.getByText(label, { exact: true })).toBeVisible()
      }
    }
    await dialog.getByRole('button', { name: 'Cerrar detalle de materia' }).click()
  }
  expect(colors[0]).not.toBe(colors[1])
})

test('carga, reintento y respuesta tardía al cambiar de nodo', async ({ page }) => {
  let release!: () => void
  const delayed = new Promise<void>(resolve => { release = resolve })
  let finish!: () => void
  const finished = new Promise<void>(resolve => { finish = resolve })
  let calls = 0
  await openBoard(page, async (route, id) => {
    if (id === first.id) {
      await delayed
      await route.fulfill({ json: detail(first, [recent]) })
      finish()
    } else if (++calls === 1) {
      await route.fulfill({ status: 503, json: { detail: 'Detalle temporalmente no disponible.' } })
    } else {
      await route.fulfill({ json: detail(second, [{ ...earlier, calificacion: null }]) })
    }
  })
  const started = page.waitForRequest(`**/courses/${first.id}/`)
  await card(page).click()
  await started
  await expect(page.getByRole('dialog').getByRole('status')).toBeVisible()
  await page.keyboard.press('Escape')
  await card(page, second).click()
  const dialog = page.getByRole('dialog', { name: second.nombre })
  await expect(dialog.getByRole('alert')).toContainText('Detalle temporalmente no disponible.')
  await dialog.getByRole('button', { name: 'Reintentar' }).click()
  await expect(dialog.getByText('No hay calificaciones registradas para este intento.')).toBeVisible()
  release()
  await finished
  await expect(dialog.getByText('2026-I · Intento 2')).toBeVisible()
  await expect(dialog.getByRole('table')).toHaveCount(0)
  await expect(dialog.getByText('Nota final oficial')).toHaveCount(0)
  await expect(dialog.locator('.absence-total')).toHaveText('Faltas totales—Sin dato')
})

test('las faltas sin registrar siguen sin dato al guardar una fecha', async ({ page }) => {
  const attempt = { ...recent, calificacion: {
    notas: { parcial_1: 80, parcial_2: null, examen_final: null, final: null },
    faltas: { parcial_1: null, parcial_2: null, examen_final: null, total: null },
  } }
  await openBoard(page, route => route.fulfill({ json: detail(first, [attempt]) }))
  await page.route('**/academic-records/enrollments/902/dates/', route => {
    const update = route.request().method() === 'PATCH'
    if (update) expect(route.request().postDataJSON()).toEqual({ dates: { '2': '2026-12-10' } })
    return route.fulfill({ json: { minimum: '2026-12-01', maximum: '2026-12-11',
      partials: [{ number: 2, date: update ? '2026-12-10' : null, editable: true }] } })
  })
  await card(page).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Ingresar fechas' }).click()
  await dialog.getByLabel('Fecha del parcial 2').fill('2026-12-10')
  await dialog.getByRole('button', { name: 'Guardar fechas' }).click()
  await expect(dialog.getByText('Fechas guardadas correctamente.')).toBeVisible()
  await dialog.getByRole('button', { name: 'Volver al historial' }).click()
  await expect(dialog.locator('.absence-total')).toHaveText('Faltas totales—Sin dato')
})

test('arrastrar conserva la malla y el diálogo respeta zoom y desplazamiento', async ({ page }) => {
  await page.setViewportSize({ width: 760, height: 650 })
  await openBoard(page, route => route.fulfill({ json: detail(first) }))
  await page.getByRole('button', { name: 'Acercar la malla' }).click()
  const zoom = page.locator('.curriculum-zoom-value')
  await expect(zoom).toHaveText('110%')
  const button = card(page)
  const box = (await button.boundingBox())!
  await page.mouse.move(box.x + 60, box.y + 25)
  await page.mouse.down()
  await page.mouse.move(box.x, box.y + 25, { steps: 10 })
  await page.mouse.up()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const viewport = page.locator('.curriculum-board-viewport')
  const x = await viewport.evaluate(el => el.scrollLeft)
  expect(x).toBeGreaterThan(0)
  await button.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button).toBeFocused()
  await expect(zoom).toHaveText('110%')
  expect(await viewport.evaluate(el => el.scrollLeft)).toBe(x)
})

test('cambio de carrera y cierre de sesión aíslan el mismo ID de nodo', async ({ page }) => {
  await openBoard(page, (route, id, index, user) => route.fulfill({ json: {
    ...detail(first, index ? [earlier] : [recent]), descripcion: `Descripción de prueba ${user}/${index}`,
  } }))
  async function inspect(description: string) {
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await card(page).click()
    await expect(page.getByRole('dialog').getByText(description)).toBeVisible()
    await expect(page.getByRole('dialog').getByText(/Descripción de prueba/)).toHaveCount(1)
    await page.keyboard.press('Escape')
  }
  const profile = page.getByRole('button', { name: 'Abrir menú de perfil' })
  await inspect('Descripción de prueba 10/0')
  await profile.click()
  await page.getByRole('link', { name: 'Cambiar de carrera' }).click()
  await page.getByRole('button', { name: /Carrera B/ }).click()
  await expect(page).toHaveURL(/\/inicio$/)
  await page.getByRole('link', { name: 'Mi Carrera', exact: true }).click()
  await inspect('Descripción de prueba 10/1')
  await profile.click()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page).toHaveURL(/acceso$/)
  await page.getByLabel('Código de estudiante').fill(contexts[1].codigo)
  await page.getByLabel('Contraseña', { exact: true }).fill('solo-prueba')
  await page.getByRole('button', { name: 'Acceder' }).click()
  await expect(page).toHaveURL(/\/inicio$/)
  await page.getByRole('link', { name: 'Mi Carrera', exact: true }).click()
  await inspect('Descripción de prueba 20/1')
})

test('la renovación rechazada cierra el detalle abierto y descarta su selección', async ({ page }) => {
  await openBoard(page, route => route.fulfill({ status: 401, json: { detail: 'Acceso vencido.' } }))
  await expect(card(page)).toBeVisible()
  await page.route('**/auth/refresh/', route => route.fulfill({ status: 401, json: { detail: 'Inicia sesión.' } }))
  await card(page).click()
  await expect(page).toHaveURL(/acceso$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.unroute('**/auth/refresh/')
  await page.getByLabel('Código de estudiante').fill(contexts[0].codigo)
  await page.getByLabel('Contraseña', { exact: true }).fill('solo-prueba')
  await page.getByRole('button', { name: 'Acceder' }).click()
  await expect(page).toHaveURL(/\/inicio$/)
  await page.getByRole('link', { name: 'Mi Carrera', exact: true }).click()
  await expect(card(page)).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
