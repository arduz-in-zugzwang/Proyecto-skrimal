import { emptyHome } from '../fixtures/home'
import { expect, test } from '@playwright/test'

const codes = [
  { codigo: '00201', carrera: 'Sistemas ficticia', id_malla: 1, malla: 'Malla A' },
  { codigo: '00202', carrera: 'Inteligencia Artificial ficticia', id_malla: 2, malla: 'Malla B' },
  { codigo: '00203', carrera: 'Electrónica ficticia', id_malla: 3, malla: 'Malla C' },
]

test('registro, selección inicial, cambio, recarga y cierre', async ({ page }) => {
  let selected = -1
  const session = () => ({
    usuario: { id: 10, nombre: 'Demo' }, access: 'solo-prueba', expires_at: Date.now() / 1000 + 900,
    contexto: codes[selected], codigos: codes,
  })
  await page.route('**/student-codes/', route => route.fulfill({ json: { codigos: codes } }))
  await page.route('**/api/v1/auth/**', async route => {
    const path = new URL(route.request().url()).pathname
    const data = route.request().postDataJSON()
    if (path.endsWith('/csrf/')) return route.fulfill({ json: { csrfToken: 'demo' } })
    if (path.endsWith('/lookup/')) {
      expect(data).toEqual({ ci: '00007001', complemento: '1a' })
      return route.fulfill({ json: { codigos: codes } })
    }
    if (path.endsWith('/register/')) {
      expect(data.acepta_terminos).toBe(true)
      expect(data.codigo).toBe('00202')
      selected = 1
    } else if (path.endsWith('/active-code/')) {
      expect(route.request().headers().authorization).toBe('Bearer solo-prueba')
      selected = codes.findIndex(code => code.codigo === data.codigo)
    } else if (path.endsWith('/logout/')) {
      selected = -1
      return route.fulfill({ status: 204 })
    }
    return selected < 0 ? route.fulfill({ status: 401, json: { detail: 'Inicia sesión' } })
      : route.fulfill({ json: session() })
  })
  await page.route('**/home/summary/', route => route.fulfill({ json: emptyHome(codes[selected]) }))
  await page.goto('/registro')
  await page.getByLabel('Carnet de identidad').fill('00007001')
  await page.getByLabel('Complemento').fill('1a')
  await page.getByRole('button', { name: 'Buscar mis códigos' }).click()
  await expect(page.getByLabel('Contraseña', { exact: true })).toBeDisabled()
  await page.getByLabel('Inteligencia Artificial ficticia').check()
  await page.getByLabel('Contraseña', { exact: true }).fill('Clave-demo-del-test!')
  await page.getByLabel('Confirmar contraseña').fill('Clave-demo-del-test!')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'Crear cuenta' }).click()
  await expect(page.getByRole('checkbox')).not.toBeChecked()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Crear cuenta' }).click()
  await page.getByRole('link', { name: 'Ir a Inicio' }).click()
  await expect(page.locator('.home-header p')).toHaveText('Inteligencia Artificial ficticia · 00202')
  await page.getByRole('button', { name: 'Abrir menú de perfil' }).click()
  await page.getByRole('link', { name: 'Cambiar de carrera' }).click()
  await page.getByRole('button', { name: /Electrónica ficticia/ }).click()
  await expect(page).toHaveURL(/inicio$/)
  await page.reload()
  await expect(page.locator('.home-header p')).toHaveText('Electrónica ficticia · 00203')
  await page.getByRole('button', { name: 'Abrir menú de perfil' }).click()
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page).toHaveURL(/acceso$/)
})

test('error de consulta permite corregir el CI', async ({ page }) => {
  await page.route('**/register/lookup/', route => route.fulfill({ status: 400, json: { detail: 'Registro no disponible.' } }))
  await page.goto('/registro')
  await page.getByLabel('Carnet de identidad').fill('99999999')
  await page.getByRole('button', { name: 'Buscar mis códigos' }).click()
  await expect(page.getByRole('alert')).toHaveText('Registro no disponible.')
  await expect(page.getByLabel('Carnet de identidad')).toBeEnabled()
})

test('ruta protegida y login con el código de otra trayectoria', async ({ page }) => {
  await page.route('**/auth/csrf/', route => route.fulfill({ json: { csrfToken: 'demo' } }))
  await page.route('**/auth/refresh/', route => route.fulfill({ status: 401, json: { detail: 'Acceso vencido.' } }))
  await page.route('**/auth/login/', route => {
    const data = route.request().postDataJSON()
    if (data.password !== 'Válida-del-test!') {
      return route.fulfill({ status: 401, json: { detail: 'Código o contraseña incorrectos.' } })
    }
    expect(data.codigo).toBe('00203')
    return route.fulfill({ json: {
      usuario: { id: 10, nombre: 'Demo' }, access: 'solo-prueba', expires_at: Date.now() / 1000 + 900,
      contexto: codes[2], codigos: codes,
    } })
  })
  await page.route('**/home/summary/', route => route.fulfill({ json: emptyHome(codes[2]) }))
  await page.goto('/inicio')
  await page.getByLabel('Código de estudiante').fill('00203')
  await page.getByLabel('Contraseña', { exact: true }).fill('incorrecta')
  await page.getByRole('button', { name: 'Acceder' }).click()
  await expect(page.getByRole('alert')).toContainText('incorrectos')
  await page.getByLabel('Contraseña', { exact: true }).fill('Válida-del-test!')
  await page.getByRole('button', { name: 'Acceder' }).click()
  await expect(page).toHaveURL(/inicio$/)
  await expect(page.locator('.home-header p')).toHaveText('Electrónica ficticia · 00203')
})
