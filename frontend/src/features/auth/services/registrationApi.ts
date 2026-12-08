import type { Access } from '../../../stores/authStore'
import { request } from '../../../api/client'
import { endpoints } from '../../../api/endpoints'
import type { AcademicContext } from '../../../types/academic'

export interface Identity { ci: string; complemento: string }
export interface Registration extends Identity {
  codigo: string
  password: string
  confirmar_password: string
  acepta_terminos: boolean
}

export const lookup = (identity: Identity) =>
  request<{ codigos: AcademicContext[] }>(endpoints.lookup, { method: 'POST', body: JSON.stringify(identity) })

export async function registerAccount(form: Registration) {
  const { csrfToken } = await request<{ csrfToken: string }>(endpoints.csrf)
  return request<{ detail: string; contexto: AcademicContext } & Partial<Access>>(endpoints.register, {
    method: 'POST', headers: { 'X-CSRFToken': csrfToken }, body: JSON.stringify(form),
  })
}
