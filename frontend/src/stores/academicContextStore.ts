import { useSyncExternalStore } from 'react'
import type { AcademicContext } from '../types/academic'

let current: AcademicContext | null = null
const listeners = new Set<() => void>()
export const getAcademicContext = () => current

export function setAcademicContext(value: AcademicContext | null) {
  current = value
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export const useAcademicContext = () => useSyncExternalStore(subscribe, getAcademicContext)
