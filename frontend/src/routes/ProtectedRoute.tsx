import { useEffect, useState } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAccess } from '../stores/authStore'
import { refreshAccess } from '../features/auth/services/sessionApi'
import { ApiError, readableError } from '../api/client'

export function ProtectedRoute() {
  const session = useAccess()
  const [checking, setChecking] = useState(!session)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function renew() {
      setChecking(true)
      setError('')
      try { await refreshAccess() }
      catch (err) {
        if (active && !(err instanceof ApiError && [401, 403].includes(err.status))) {
          setError(readableError(err))
        }
      } finally { if (active) setChecking(false) }
    }

    const remaining = session ? session.expires_at * 1000 - Date.now() : 0
    let timer: number | undefined
    if (!session || remaining <= 0) {
      void renew()
    } else {
      setChecking(false)
      setError('')
      timer = window.setTimeout(renew, remaining > 60_000 ? remaining - 30_000 : remaining)
    }
    return () => { active = false; window.clearTimeout(timer) }
  }, [session])

  if (checking) return <p role="status">Comprobando acceso…</p>
  if (error) return <main><p role="alert">{error}</p><button onClick={async () => {
    setChecking(true)
    setError('')
    try { await refreshAccess() }
    catch (err) { if (!(err instanceof ApiError && [401, 403].includes(err.status))) setError(readableError(err)) }
    finally { setChecking(false) }
  }}>Reintentar</button></main>
  return session ? <Outlet /> : <Navigate replace to="/acceso" />
}
