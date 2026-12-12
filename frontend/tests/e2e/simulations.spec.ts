import { expect, test } from '@playwright/test'

test('guarda alternativas independientes y usa notas nuevas sin alterar las anteriores', async ({ page }) => {
  const initialContext = { codigo: '00201', carrera: 'Sistemas', id_malla: 1, malla: 'Malla A' }
  let context = initialContext
  let accountId = 10
  let official = 60

  await page.route('**/api/v1/auth/**', route => route.fulfill({ json: {
    usuario: { id: accountId, nombre: 'Demo' },
    access: `demo-${accountId}-${context.codigo}`,
    expires_at: Date.now() / 1000 + 900,
    contexto: context,
    codigos: [context],
  } }))
  await page.route(/\/curriculum\/active\/(\?personal=1)?$/, route => route.fulfill({ json: {
    carrera: { id: 1, nombre: context.carrera },
    malla: { id: context.id_malla, nombre: context.malla, version: 1, pdf: null },
    semestres: [
      { id: 1, numero: 1, materias: [
        { id: 9, materia_id: 4, codigo: 'SIS100', nombre: 'Algorítmica', creditos: 12, area: { id: 1, nombre: 'Sistemas' } },
      ] },
      { id: 2, numero: 2, materias: [
        { id: 10, materia_id: 5, codigo: 'SIS200', nombre: 'Estructuras', creditos: 9, area: { id: 1, nombre: 'Sistemas' } },
      ] },
    ],
    prerrequisitos: [{ id: 1, materia_predecesora_id: 9, materia_dependiente_id: 10 }],
  } }))
  await page.route(/\/academic-records\/grades\/active\/\?resumen=1$/, route => route.fulfill({ json: {
    notas: { 9: { primer_parcial: 0, segundo_parcial: 81, examen_final: 83, nota_final: official, acreditada: true } },
    reprobaciones: 10,
  } }))

  await page.goto('/mi-carrera')
  const plan = page.getByRole('region', { name: 'Simulación', exact: true })
  const trajectory = page.getByRole('region', { name: 'Mi trayectoria' })
  const card = plan.getByRole('button', { name: /Algorítmica/ })
  await page.setViewportSize({ width: 1440, height: 900 })
  const getCardColor = (locator: typeof card) => locator.evaluate(element => getComputedStyle(element).backgroundColor)
  const officialCardColor = await getCardColor(page.getByRole('button', { name: /Algorítmica/ }))
  await page.getByRole('link', { name: 'Ver simulaciones' }).click()
  await expect(page.getByText('Todavía no tienes simulaciones guardadas.')).toBeVisible()

  const detailRequests: number[] = []
  await page.route('**/curriculum/active/courses/**', route => {
    const id = Number(new URL(route.request().url()).pathname.split('/').at(-2))
    expect([9, 10]).toContain(id)
    expect(route.request().headers().authorization).toBe(`Bearer demo-${accountId}-${context.codigo}`)
    detailRequests.push(id)
    const hasHistory = id === 9
    return route.fulfill({ json: {
      id, materia_id: hasHistory ? 4 : 5, codigo: hasHistory ? 'SIS100' : 'SIS200',
      nombre: hasHistory ? 'Algorítmica' : 'Estructuras', semestre_original: hasHistory ? 1 : 2,
      creditos: hasHistory ? 12 : 9, descripcion: null, prerrequisitos: [], sucesoras: [],
      estado_resumen: hasHistory ? { valor: 'aprobado', origen: 'ultimo_intento_cronologico', inscripcion_id: 101 } : null,
      intentos: hasHistory ? [{
        id: 101, numero: 1, estado_registrado: 'aprobado',
        periodo: { id: 1, nombre: 'PRIMERO2026', inicio: '2026-02-02', fin: '2026-06-26' },
        calificacion: { notas: { parcial_1: 0, parcial_2: 81, examen_final: 83, final: official },
          faltas: { parcial_1: 2, parcial_2: 1, examen_final: 3, total: 6 } },
      }] : [],
    } })
  })

  await page.getByRole('button', { name: 'Nueva simulación' }).click()
  await expect(page.getByText(/Pulsa «Guardar simulación»/i)).toBeVisible()
  await expect(page.getByLabel('Nombre de la simulación')).toHaveAttribute('maxlength', '80')
  await page.getByLabel('Nombre de la simulación').fill('Plan A')
  await expect(plan.locator('.curriculum-prerequisite-path')).toHaveCount(1)
  expect(await getCardColor(card)).toBe(officialCardColor)
  await expect(trajectory).toBeVisible()
  expect((await trajectory.boundingBox())!.x).toBeLessThan((await plan.boundingBox())!.x)
  await page.setViewportSize({ width: 390, height: 844 })
  expect((await trajectory.boundingBox())!.y).toBeGreaterThan((await plan.boundingBox())!.y)
  expect((await trajectory.boundingBox())!.width).toBe((await plan.boundingBox())!.width)
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.getByLabel('Nota final hipotética')).toHaveCount(0)
  await expect(page.getByLabel('Semestre planificado')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Quitar semestre/ })).toBeDisabled()
  await page.getByRole('button', { name: 'Añadir semestre' }).click()
  await page.getByRole('button', { name: 'Añadir semestre' }).click()
  await page.getByRole('button', { name: 'Quitar semestre 4' }).click()
  await expect(plan.getByRole('heading', { name: 'Semestre 4' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(plan.getByRole('heading', { name: 'Semestre 4' })).toBeVisible()
  await page.getByRole('button', { name: 'Rehacer' }).click()
  await expect(plan.getByRole('heading', { name: 'Semestre 4' })).toHaveCount(0)
  const viewMode = page.getByRole('button', { name: 'Explorar malla' })
  const editMode = page.getByRole('button', { name: 'Mover materias' })
  const zoom = plan.locator('.curriculum-zoom-value')
  const structure = plan.getByRole('button', { name: /Estructuras/ })
  const semester = (number: number) => plan.locator('.semester-column').filter({
    has: page.getByRole('heading', { name: `Semestre ${number}`, exact: true }),
  })

  await expect(viewMode).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Límite de reprobaciones excedido.')).toHaveCount(0)
  const modesBounds = await page.getByRole('group', { name: 'Modo de la malla' }).boundingBox()
  const zoomBounds = await plan.getByRole('button', { name: 'Alejar la malla' }).boundingBox()
  expect(modesBounds!.x + modesBounds!.width).toBeLessThan(zoomBounds!.x)
  await expect(structure).toHaveAttribute('draggable', 'false')
  await structure.click()
  const structureDetail = page.getByRole('dialog', { name: 'Estructuras' })
  await expect(structureDetail.getByText('Sin inscripciones registradas para esta materia.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(structure).toBeFocused()
  expect(detailRequests).toEqual([10])
  await expect(page.getByLabel('Mover Estructuras a otro semestre')).toHaveCount(0)
  await structure.dragTo(semester(3).getByRole('heading'))
  await expect(semester(2).getByRole('button', { name: /Estructuras/ })).toBeVisible()
  await plan.getByRole('button', { name: 'Alejar la malla' }).click()
  await expect(zoom).toHaveText('90%')

  await editMode.click()
  await expect(editMode).toHaveAttribute('aria-pressed', 'true')
  await expect(zoom).toHaveText('90%')
  await structure.hover()
  await page.mouse.wheel(0, 100)
  await expect(zoom).toHaveText('77%')
  await plan.getByRole('button', { name: '100%' }).click()
  await card.click()
  await expect(card).toHaveAttribute('aria-pressed', 'true')
  await expect(card).toHaveAttribute('draggable', 'false')
  await expect(page.getByText(/está acreditada y debe permanecer/)).toBeVisible()
  await expect(structure).toHaveAttribute('draggable', 'true')
  await structure.dragTo(semester(3).getByRole('heading'))
  await expect(semester(3).getByRole('button', { name: /Estructuras/ })).toBeVisible()
  await expect(structure.getByText('Desde Semestre 2')).toBeVisible()
  await expect(trajectory.getByRole('button', { name: /Estructuras/ })).toHaveAttribute('draggable', 'false')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(detailRequests).toEqual([10])
  await structure.click()
  await page.getByLabel('Mover Estructuras a otro semestre').selectOption('1')
  await expect(semester(1).getByRole('button', { name: /Estructuras/ })).toBeVisible()
  await viewMode.click()
  await expect(structure).toHaveAttribute('draggable', 'false')
  await expect(page.getByLabel('Mover Estructuras a otro semestre')).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(detailRequests).toEqual([10])
  const reset = page.getByRole('button', { name: 'Restablecer simulación' })
  const confirmation = page.getByRole('dialog', { name: '¿Restablecer la simulación?' })
  await reset.click()
  await confirmation.getByRole('button', { name: 'Cancelar' }).click()
  await expect(plan.getByRole('heading', { name: 'Semestre 3' })).toBeVisible()
  await reset.click()
  await confirmation.getByRole('button', { name: 'Sí, restablecer' }).click()
  await expect(plan.getByRole('heading', { name: 'Semestre 3' })).toHaveCount(0)
  await expect(page.getByLabel('Nombre de la simulación')).toHaveValue('Plan A')
  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(plan.getByRole('heading', { name: 'Semestre 3' })).toBeVisible()
  await expect(semester(1).getByRole('button', { name: /Estructuras/ })).toBeVisible()
  await page.getByRole('button', { name: 'Guardar simulación' }).click()
  await expect(page.getByText('Los cambios se guardan automáticamente.')).toBeVisible()
  await page.getByRole('button', { name: 'Ocultar mi trayectoria' }).click()
  await expect(trajectory).toBeHidden()
  await page.getByRole('button', { name: 'Volver a simulaciones' }).click()

  official = 78
  await page.getByRole('button', { name: 'Nueva simulación' }).click()
  await page.getByLabel('Nombre de la simulación').fill('Plan B')
  await expect(plan.getByRole('heading', { name: 'Semestre 3' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Guardar simulación' }).click()
  await page.getByRole('button', { name: 'Volver a simulaciones' }).click()

  // Simula un plan de la versión anterior con una materia movida a un semestre añadido.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(item => item.startsWith('skrimal:simulations:') &&
      JSON.parse(localStorage.getItem(item)!).name === 'Plan A')!
    const legacy = JSON.parse(localStorage.getItem(key)!)
    delete legacy.curriculum
    for (const course of legacy.courses) {
      delete course.originalSemester
      delete course.credits
    }
    legacy.courses[0].hypothetical = 99
    legacy.courses[0].semester = 3
    localStorage.setItem(key, JSON.stringify(legacy))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Plan A', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Mostrar mi trayectoria' })).toHaveAttribute('aria-expanded', 'false')
  await page.getByRole('button', { name: 'Mostrar mi trayectoria' }).click()
  await trajectory.getByRole('button', { name: /Algorítmica/ }).click()
  const trajectoryDetail = page.getByRole('dialog', { name: 'Algorítmica' })
  await expect(trajectoryDetail.locator('.official-mark strong')).toHaveText('78')
  await expect(trajectoryDetail.locator('.absence-total')).toHaveText('Faltas totales6')
  await trajectoryDetail.getByRole('button', { name: 'Cerrar detalle de materia' }).click()
  await expect(plan.locator('.curriculum-prerequisite-path')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Quitar semestre' })).toBeDisabled()
  await expect(reset).toBeEnabled()
  const thirdSemester = semester(3)
  await thirdSemester.getByRole('button', { name: /Algorítmica/ }).click()
  const detail = page.getByRole('dialog', { name: 'Algorítmica' })
  await expect(detail.getByText('Semestre original 1')).toBeVisible()
  await expect(detail.locator('.official-mark strong')).toHaveText('78')
  await expect(detail.locator('.absence-total')).toHaveText('Faltas totales6')
  await expect(detail.getByText('PRIMERO2026 · Intento 1')).toBeVisible()
  await detail.getByRole('button', { name: 'Cerrar detalle de materia' }).click()
  await expect(card).toBeFocused()
  await expect(thirdSemester.getByRole('button', { name: /Algorítmica/ })).toBeVisible()
  await page.getByLabel('Nombre de la simulación').fill('Plan A revisado')
  await editMode.click()
  await structure.click()
  await page.getByLabel('Mover Estructuras a otro semestre').selectOption('3')
  await page.getByRole('button', { name: 'Volver a simulaciones' }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Plan A revisado', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Plan B', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Plan A revisado', exact: true }).click()
  await expect(thirdSemester.getByRole('button', { name: /Estructuras/ })).toBeVisible()

  async function checkNewContext(finalGrade: number) {
    official = finalGrade
    await page.reload()
    await expect(page.getByText('Todavía no tienes simulaciones guardadas.')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: 'Nueva simulación' }).click()
    await card.click()
    await expect(detail.locator('.official-mark strong')).toHaveText(String(finalGrade))
  }

  await card.click()
  await expect(detail.locator('.official-mark strong')).toHaveText('78')
  accountId += 1
  await checkNewContext(86)
  accountId -= 1
  context = { ...initialContext, carrera: 'Industrial' }
  await page.reload()
  await expect(page.getByText('Todavía no tienes simulaciones guardadas.')).toBeVisible()
  context = { ...initialContext, codigo: '00202', carrera: 'Industrial' }
  await checkNewContext(91)
  context = initialContext
  await page.reload()
  await expect(page.getByRole('button', { name: 'Plan A revisado', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Plan B', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Plan B', exact: true }).click({ button: 'right' })
  const actions = page.getByRole('group', { name: 'Acciones de Plan B' })
  await actions.getByRole('button', { name: 'Renombrar' }).click()
  const rename = page.getByRole('dialog', { name: 'Renombrar simulación' })
  await rename.getByRole('textbox').fill('Plan renombrado')
  await rename.getByRole('button', { name: 'Guardar nombre' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Acciones de Plan renombrado' }).click()
  await page.getByRole('group', { name: 'Acciones de Plan renombrado' }).getByRole('button', { name: 'Editar' }).click()
  await expect(page.getByLabel('Nombre de la simulación')).toHaveValue('Plan renombrado')
  await page.getByRole('button', { name: 'Volver a simulaciones' }).click()
  await page.getByRole('button', { name: 'Plan renombrado', exact: true }).click({ button: 'right' })
  await page.getByRole('group', { name: 'Acciones de Plan renombrado' }).getByRole('button', { name: 'Eliminar' }).click()
  await page.getByRole('dialog', { name: '¿Eliminar simulación?' }).getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByRole('button', { name: 'Plan renombrado', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Seleccionar', exact: true }).click()
  await page.getByRole('button', { name: 'Plan renombrado', exact: true }).click()
  await page.getByRole('button', { name: 'Plan A revisado', exact: true }).click()
  await page.getByRole('button', { name: 'Eliminar seleccionadas' }).click()
  await page.getByRole('dialog', { name: '¿Eliminar 2 simulaciones?' }).getByRole('button', { name: 'Eliminar', exact: true }).click()
  await page.reload()
  await expect(page.getByText('Todavía no tienes simulaciones guardadas.')).toBeVisible()
})

test('bloquea prerrequisitos invertidos y exceso de créditos sin bloquear la carga mínima', async ({ page }) => {
  const context = { codigo: '00201', carrera: 'Sistemas', id_malla: 1, malla: 'Malla A' }
  await page.route('**/api/v1/auth/**', route => route.fulfill({ json: {
    usuario: { id: 10, nombre: 'Demo' }, access: 'solo-prueba',
    expires_at: Date.now() / 1000 + 900, contexto: context, codigos: [context],
  } }))
  const course = (id: number, nombre: string, creditos: number) => ({
    id, materia_id: id, codigo: `M${id}`, nombre, creditos, area: { id: 1, nombre: 'Sistemas' },
  })
  const prerequisite = (source: number, successor: number) => ({
    id: source, materia_predecesora_id: source, materia_dependiente_id: successor,
  })
  await page.route(/\/curriculum\/active\/(\?personal=1)?$/, route => route.fulfill({ json: {
    carrera: { id: 1, nombre: context.carrera },
    malla: { id: 1, nombre: context.malla, version: 1, pdf: null },
    semestres: [
      { id: 1, numero: 1, materias: [course(1, 'Algorítmica I', 8)] },
      { id: 2, numero: 2, materias: [course(2, 'Algorítmica II', 6), course(4, 'Electiva', 9)] },
      { id: 3, numero: 3, materias: [course(3, 'Algorítmica III', 5), course(5, 'Arquitectura', 23)] },
      { id: 4, numero: 4, materias: [course(6, 'Seminario de Grado', 12)] },
    ],
    prerrequisitos: [prerequisite(1, 2), prerequisite(2, 3)],
  } }))
  await page.route(/\/academic-records\/grades\/active\/\?resumen=1$/, route => route.fulfill({ json: {
    notas: {}, reprobaciones: 11,
  } }))

  await page.goto('/mi-carrera/simulaciones')
  await page.getByRole('button', { name: 'Nueva simulación' }).click()
  const plan = page.getByRole('region', { name: 'Simulación', exact: true })
  const panel = page.getByRole('region', { name: 'Movimientos y avisos' })
  await expect(panel.getByText(/historial oficial registra 11/)).toBeVisible()
  const semesters = (number: number) => plan.locator('.semester-column').filter({
    has: page.getByRole('heading', { name: `Semestre ${number}`, exact: true }),
  })
  await expect(semesters(1).getByText('Faltan 13 créditos')).toBeVisible()
  await expect(semesters(4).getByText(/Faltan/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Añadir semestre' }).click()
  await expect(semesters(5).getByText('Faltan 21 créditos')).toBeVisible()
  await page.getByRole('button', { name: 'Mover materias' }).click()
  await expect(semesters(5).getByText('Faltan 21 créditos')).toBeVisible()
  const second = plan.getByRole('button', { name: /Algorítmica II,/ })
  await second.dragTo(semesters(1).getByRole('heading'))
  await expect(semesters(1).getByRole('button', { name: /Algorítmica II,/ })).toBeVisible()
  const third = plan.getByRole('button', { name: /Algorítmica III,/ })
  await third.click()
  await panel.getByRole('combobox').selectOption('1')
  await expect(panel.getByText('Cambio bloqueado.')).toHaveCount(0)
  await expect(semesters(1).getByText('Faltan 2 créditos')).toBeVisible()
  const first = plan.getByRole('button', { name: /Algorítmica I,/ })
  await first.click()
  await panel.getByRole('combobox').selectOption('3')
  const blocked = panel.getByRole('alert')
  await expect(blocked).toContainText('Se conservó la distribución anterior.')
  await expect(blocked.getByRole('listitem')).toHaveCount(3)
  await expect(blocked).toContainText('prerrequisito indirecto')
  await expect(blocked).toContainText('31 créditos')
  await expect(semesters(1).getByRole('button', { name: /Algorítmica I,/ })).toBeVisible()
  await second.click()
  await panel.getByRole('combobox').selectOption('2')
  await expect(panel.getByRole('alert')).toContainText('Algorítmica III')
  await expect(semesters(1).getByRole('button', { name: /Algorítmica II,/ })).toBeVisible()
  await plan.getByRole('button', { name: /Arquitectura,/ }).click()
  await panel.getByRole('combobox').selectOption('4')
  await expect(panel.getByRole('alert')).toContainText('35 créditos')
  await expect(semesters(4).getByText(/Faltan/)).toHaveCount(0)
  await page.getByLabel('Nombre de la simulación').fill('Plan validado')
  await expect(page.getByRole('button', { name: 'Guardar simulación' })).toBeEnabled()
  await page.getByRole('button', { name: 'Guardar simulación' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Plan validado', exact: true }).click()
  await expect(semesters(1).getByRole('button', { name: /Algorítmica I,/ })).toBeVisible()
  await expect(semesters(3).getByRole('button', { name: /Arquitectura,/ })).toBeVisible()
  await expect(semesters(5).getByText('Faltan 21 créditos')).toBeVisible()
})
