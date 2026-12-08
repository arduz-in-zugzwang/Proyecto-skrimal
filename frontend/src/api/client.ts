export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')
  if (options.body) headers.set('Content-Type', 'application/json')
  const response = await fetch('/api/v1' + path, {
    ...options, headers, credentials: 'same-origin', cache: 'no-store',
  })
  const data = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    const detail = data?.detail ?? (data && Object.values(data).flat().join(' '))
    throw new ApiError(detail || 'No se pudo completar la solicitud.', response.status)
  }
  return data as T
}

export function readableError(error: unknown): string {
  return error instanceof ApiError ? error.message : 'No se pudo conectar con SKRIMAL. Vuelve a intentarlo.'
}
