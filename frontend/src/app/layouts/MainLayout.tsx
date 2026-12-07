import { useState } from 'react'
import { Link, Outlet, useNavigate } from 'react-router-dom'
import { logout } from '../../features/auth/services/sessionApi'
import { readableError } from '../../api/client'

export function MainLayout() {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  return <><header className="masthead"><strong>SKRIMAL</strong>
    <button aria-label="Abrir menú de perfil" aria-expanded={open} onClick={() => setOpen(!open)}>◉ Perfil</button></header>
    {open && <nav className="profile-menu" aria-label="Perfil">
      <Link to="/perfil/carreras" onClick={() => setOpen(false)}>Cambiar de carrera</Link>
      <button disabled={busy} onClick={async () => {
        setBusy(true)
        try { await logout(); navigate('/acceso', { replace: true }) }
        catch (err) { setError(readableError(err)) }
        finally { setBusy(false) }
      }}>Cerrar sesión</button></nav>}
    {error && <p role="alert">{error}</p>}
    <main className="workspace"><Outlet /></main></>
}
