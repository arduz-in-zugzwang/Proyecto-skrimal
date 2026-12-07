import { ApiError, request } from '../../../api/client'
import { endpoints } from '../../../api/endpoints'
import { getAccess, replaceAccess, type Access } from '../../../stores/authStore'

async function post<T>(path: string, body: object = {}, access?: string) {
  const { csrfToken } = await request<{ csrfToken: string }>(endpoints.csrf)
  const headers = new Headers({ 'X-CSRFToken': csrfToken })
  if (access) headers.set('Authorization', 'Bearer ' + access)
  return request<T>(path, { headers, method: 'POST', body: JSON.stringify(body) })
}

// Las operaciones que pueden cambiar la cookie se completan en orden en esta pestaña.
let tail = Promise.resolve()
function sequential<T>(operation: () => Promise<T>) {
  const result = tail.then(operation)
  tail = result.then(() => undefined, () => undefined)
  return result
}

let refreshing: Promise<Access> | null = null
export function refreshAccess() {
  refreshing ??= sequential(async () => {
    try {
      const result = await post<Access>(endpoints.refresh)
      replaceAccess(result)
      return result
    } catch (error) {
      if (error instanceof ApiError && [401, 403].includes(error.status)) replaceAccess(null)
      throw error
    }
  }).finally(() => { refreshing = null })
  return refreshing
}

export const login = (codigo: string, password: string) => sequential(async () => {
  replaceAccess(await post<Access>(endpoints.login, { codigo, password }))
})

export async function switchCareer(codigo: string) {
  const session = getAccess()
  if (!session) throw new ApiError('Inicia sesión para continuar.', 401)
  try {
    await sequential(async () => replaceAccess(await post<Access>(endpoints.activeCode, { codigo }, session.access)))
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error
    const renewed = await refreshAccess()
    if (renewed.usuario.id !== session.usuario.id) throw new ApiError('La cuenta ha cambiado.', 409)
    await sequential(async () => replaceAccess(await post<Access>(endpoints.activeCode, { codigo }, renewed.access)))
  }
}

export const logout = () => sequential(async () => {
  await post<void>(endpoints.logout)
  replaceAccess(null)
})
