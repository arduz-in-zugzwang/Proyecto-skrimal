import { Outlet } from 'react-router-dom'

export function AuthLayout() {
  return <><header className="masthead"><strong>SKRIMAL</strong></header>
    <main className="auth-backdrop"><section className="panel"><Outlet /></section></main></>
}
