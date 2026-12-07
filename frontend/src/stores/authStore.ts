import { useSyncExternalStore } from 'react'
import { getAcademicContext, setAcademicContext } from './academicContextStore'
import { queryClient } from '../api/queryClient'
import type { AcademicContext } from '../types/academic'

interface Session {
  access: string
  expires_at: number
  usuario: { id: number; nombre: string }
}

export interface Access extends Session {
  contexto: AcademicContext
  codigos: AcademicContext[]
}

let session: Session | null = null
const listeners = new Set<() => void>()
export const getAccess = () => session

export function replaceAccess(value: Access | null) {
  const changed = value?.usuario.id !== session?.usuario.id || value?.contexto.codigo !== getAcademicContext()?.codigo
  if (changed || !value) {
    void queryClient.cancelQueries()
    queryClient.clear()
  }
  session = value && { access: value.access, usuario: value.usuario, expires_at: value.expires_at }
  setAcademicContext(value?.contexto ?? null)
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const useAccess = () => useSyncExternalStore(subscribe, getAccess)
