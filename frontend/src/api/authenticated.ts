import { ApiError, request } from './client'
import { refreshAccess } from '../features/auth/services/sessionApi'
import { getAcademicContext } from '../stores/academicContextStore'
import { getAccess } from '../stores/authStore'

// Las lecturas pertenecen a la cuenta y trayectoria que las inició.
export async function authenticatedGet<T>(path: string, signal: AbortSignal, options: RequestInit = {}): Promise<T> {
  const user = getAccess()?.usuario.id
  const context = getAcademicContext()
  const current = () => {
    const session = getAccess()
    const active = getAcademicContext()
    if (!session || session.usuario.id !== user || signal.aborted ||
        active?.codigo !== context?.codigo || active?.carrera !== context?.carrera ||
        active?.id_malla !== context?.id_malla) {
      throw new DOMException('La consulta ha cambiado de contexto.', 'AbortError')
    }
    return session.access
  }
  const read = () => request<T>(path, { ...options, signal, headers: { Authorization: 'Bearer ' + current() } })
  let result: T
  try { result = await read() }
  catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error
    current()
    await refreshAccess()
    result = await read()
  }
  current()
  return result
}

export async function authenticatedGetBlob(path: string, signal: AbortSignal): Promise<Blob> {
  const user = getAccess()?.usuario.id
  const context = getAcademicContext()
  const current = () => {
    const session = getAccess()
    const active = getAcademicContext()
    if (!session || session.usuario.id !== user || signal.aborted ||
        active?.codigo !== context?.codigo || active?.carrera !== context?.carrera ||
        active?.id_malla !== context?.id_malla) {
      throw new DOMException('La consulta ha cambiado de contexto.', 'AbortError')
    }
    return session.access
  }
  const read = async () => {
    const response = await fetch('/api/v1' + path, {
      signal, credentials: 'same-origin', cache: 'no-store',
      headers: { Authorization: 'Bearer ' + current(), Accept: 'application/pdf, application/json' },
    })
    if (!response.ok) {
      const data = await response.json().catch(() => null)
      throw new ApiError(data?.detail || 'No se pudo obtener el PDF oficial.', response.status)
    }
    return response.blob()
  }
  let result: Blob
  try { result = await read() }
  catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error
    current()
    await refreshAccess()
    result = await read()
  }
  current()
  return result
}
