import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { readableError } from '../../../api/client'
import { login } from '../services/sessionApi'

export function LoginPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const { register, handleSubmit, formState: { isSubmitting } } = useForm<{codigo: string; password: string}>({
    defaultValues: { codigo: location.state?.codigo ?? '', password: '' },
  })
  return <form onSubmit={handleSubmit(async values => {
    setError('')
    try { await login(values.codigo.trim(), values.password); navigate('/inicio', { replace: true }) }
    catch (err) { setError(readableError(err)) }
  })}><h1>Iniciar sesión</h1>
    <label>Código de estudiante<input autoComplete="username" required maxLength={30} {...register('codigo')} /></label>
    <label>Contraseña<input type="password" autoComplete="current-password" required {...register('password')} /></label>
    {error && <p role="alert">{error}</p>}
    <p>¿No tienes una cuenta? <Link to="/registro">Regístrate</Link></p>
    <button disabled={isSubmitting}>{isSubmitting ? 'Ingresando…' : 'Acceder'}</button>
  </form>
}
