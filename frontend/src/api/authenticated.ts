import { ApiError, request } from './client'
import { refreshAccess } from '../features/auth/services/sessionApi'
import { getAcademicContext } from '../stores/academicContextStore'
import { getAccess } from '../stores/authStore'

// Las lecturas pertenecen a la cuenta y trayectoria que las inició.
export async function authenticatedGet<T>(path: string, signal: AbortSignal): Promise<T> {
  const user = getAccess()?.usuario.id
  const code = getAcademicContext()?.codigo
  const current = () => {
    const session = getAccess()
    if (!session || session.usuario.id !== user || getAcademicContext()?.codigo !== code || signal.aborted) {
      throw new DOMException('La consulta ha cambiado de contexto.', 'AbortError')
    }
    return session.access
  }
  const read = () => request<T>(path, { signal, headers: { Authorization: 'Bearer ' + current() } })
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
