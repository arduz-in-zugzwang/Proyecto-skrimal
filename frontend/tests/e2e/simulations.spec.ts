import { expect, test } from '@playwright/test'

test('guarda alternativas independientes y usa notas nuevas sin alterar las anteriores', async ({ page }) => {
  const initialContext = { codigo: '00201', carrera: 'Sistemas', id_malla: 1, malla: 'Malla A' }
  let context = initialContext
  let accountId = 10
  let official = 60

  await page.route('**/api/v1/auth/**', route => route.fulfill({ json: {
    usuario: { id: accountId, nombre: 'Demo' },
    access: 'solo-prueba',
    expires_at: Date.now() / 1000 + 900,
    contexto: context,
    codigos: [context],
  } }))
  await page.route('**/curriculum/active/', route => route.fulfill({ json: {
    carrera: { id: 1, nombre: context.carrera },
    malla: { id: context.id_malla, nombre: context.malla, version: 1, pdf: null },
    semestres: [
      { id: 1, numero: 1, materias: [
        { id: 9, materia_id: 4, codigo: 'SIS100', nombre: 'Algorítmica', area: { id: 1, nombre: 'Sistemas' } },
      ] },
      { id: 2, numero: 2, materias: [
        { id: 10, materia_id: 5, codigo: 'SIS200', nombre: 'Estructuras', area: { id: 1, nombre: 'Sistemas' } },
      ] },
    ],
    prerrequisitos: [{ id: 1, materia_predecesora_id: 9, materia_dependiente_id: 10 }],
  } }))
  await page.route('**/academic-records/grades/active/', route => route.fulfill({ json: {
    9: { primer_parcial: 0, segundo_parcial: 81, examen_final: 83, nota_final: official },
  } }))

  await page.goto('/mi-carrera')
  const card = page.getByRole('button', { name: /Algorítmica/ })
  const getCardColor = () => card.evaluate(element => getComputedStyle(element).backgroundColor)
  const officialCardColor = await getCardColor()
  await page.getByRole('link', { name: 'Ver simulaciones' }).click()
  await expect(page.getByText('Todavía no tienes simulaciones guardadas.')).toBeVisible()

  await page.getByRole('button', { name: 'Nueva simulación' }).click()
  await page.getByLabel('Nombre de la simulación').fill('Plan A')
  await expect(page.locator('.curriculum-prerequisite-path')).toHaveCount(1)
  expect(await getCardColor()).toBe(officialCardColor)
  await expect(page.getByLabel('Nota final hipotética')).toHaveCount(0)
  await expect(page.getByLabel('Semestre planificado')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Quitar semestre/ })).toBeDisabled()
  await page.getByRole('button', { name: 'Añadir semestre' }).click()
  await page.getByRole('button', { name: 'Añadir semestre' }).click()
  await page.getByRole('button', { name: 'Quitar semestre 4' }).click()
  await expect(page.getByRole('heading', { name: 'Semestre 4' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.getByRole('heading', { name: 'Semestre 4' })).toBeVisible()
  await page.getByRole('button', { name: 'Rehacer' }).click()
  await expect(page.getByRole('heading', { name: 'Semestre 4' })).toHaveCount(0)
  await card.click()
  await expect(card).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const reset = page.getByRole('button', { name: 'Restablecer simulación' })
  const confirmation = page.getByRole('dialog', { name: '¿Restablecer la simulación?' })
  await reset.click()
  await confirmation.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByRole('heading', { name: 'Semestre 3' })).toBeVisible()
  await reset.click()
  await confirmation.getByRole('button', { name: 'Sí, restablecer' }).click()
  await expect(page.getByRole('heading', { name: 'Semestre 3' })).toHaveCount(0)
  await expect(page.getByLabel('Nombre de la simulación')).toHaveValue('Plan A')
  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.getByRole('heading', { name: 'Semestre 3' })).toBeVisible()
  await page.getByRole('button', { name: 'Guardar simulación' }).click()

  official = 78
  await page.getByRole('button', { name: 'Nueva simulación' }).click()
  await page.getByLabel('Nombre de la simulación').fill('Plan B')
  await expect(page.getByRole('heading', { name: 'Semestre 3' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Guardar simulación' }).click()

  // Simula un plan de la versión anterior con una materia movida a un semestre añadido.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(item => item.startsWith('skrimal:simulations:') &&
      JSON.parse(localStorage.getItem(item)!).name === 'Plan A')!
    const legacy = JSON.parse(localStorage.getItem(key)!)
    delete legacy.curriculum
    for (const course of legacy.courses) delete course.originalSemester
    legacy.courses[0].semester = 3
    localStorage.setItem(key, JSON.stringify(legacy))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Plan A' }).click()
  await expect(page.locator('.curriculum-prerequisite-path')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Quitar semestre' })).toBeDisabled()
  await expect(reset).toBeEnabled()
  const thirdSemester = page.locator('.semester-column').filter({ has: page.getByRole('heading', { name: 'Semestre 3' }) })
  await thirdSemester.getByRole('button', { name: /Algorítmica/ }).click()
  await expect(card).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByLabel('Nombre de la simulación').fill('Plan A revisado')
  await page.getByRole('button', { name: 'Guardar simulación' }).click()
  await expect(page.getByRole('button', { name: 'Plan A revisado' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Plan B' })).toBeVisible()

  accountId += 1
  await page.reload()
  await expect(page.getByText('Todavía no tienes simulaciones guardadas.')).toBeVisible()
  accountId -= 1
  context = { ...initialContext, carrera: 'Industrial' }
  await page.reload()
  await expect(page.getByText('Todavía no tienes simulaciones guardadas.')).toBeVisible()
  context = { ...initialContext, codigo: '00202' }
  await page.reload()
  await expect(page.getByText('Todavía no tienes simulaciones guardadas.')).toBeVisible()
  context = initialContext
  await page.reload()
  await expect(page.getByRole('button', { name: 'Plan A revisado' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Plan B' })).toBeVisible()
})
