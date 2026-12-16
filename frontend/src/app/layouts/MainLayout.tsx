import './mainLayout.css'
import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { logout } from '../../features/auth/services/sessionApi'
import { readableError } from '../../api/client'
import { useAccess } from '../../stores/authStore'

export function MainLayout() {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const session = useAccess()
  const navigate = useNavigate()
  const location = useLocation()
  return <>
    {location.pathname === '/mi-carrera' && <div className="curriculum-top-title">MI CARRERA</div>}
    {location.pathname.startsWith('/foro') && <div className="curriculum-top-title">FORO</div>}
    {location.pathname === '/notificaciones' && <div className="curriculum-top-title">NOTIFICACIONES</div>}
    <header className="masthead main-masthead">
      <Link to="/inicio" className="masthead-brand">SKRIMAL</Link>
      <nav className="masthead-navigation" aria-label="Navegación principal">
        <NavLink to="/mi-carrera" className={({ isActive }) => isActive ? 'masthead-link is-active' : 'masthead-link'}>Mi Carrera</NavLink>
        <NavLink to="/foro" className={({ isActive }) => isActive ? 'masthead-link is-active' : 'masthead-link'}>Foro</NavLink>
        <NavLink to="/notificaciones" className={({ isActive }) => isActive ? 'masthead-notifications is-active' : 'masthead-notifications'} aria-label="Notificaciones">🔔</NavLink>
      </nav>
      <div className="profile-actions">
        <button type="button" className="masthead-profile" aria-label="Abrir menú de perfil" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(value => !value)}>◉</button>
        {open && <nav className="profile-menu" aria-label="Perfil">
          <p className="profile-menu-name">{session?.usuario.nombre ?? 'Estudiante'}</p>
          <Link to="/perfil/carreras" onClick={() => setOpen(false)}>Cambiar de carrera</Link>
          <Link to="/perfil/mis-publicaciones" onClick={() => setOpen(false)}>Mis publicaciones</Link>
          <button type="button" disabled={busy} onClick={async () => {
            setBusy(true)
            try { await logout(); navigate('/acceso', { replace: true }) }
            catch (err) { setError(readableError(err)) }
            finally { setBusy(false) }
          }}>Cerrar sesión</button>
        </nav>}
      </div>
    </header>
    {error && <p role="alert">{error}</p>}
    <main className="workspace"><Outlet /></main>
  </>
}
