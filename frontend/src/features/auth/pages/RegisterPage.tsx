import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { readableError } from '../../../api/client'
import type { AcademicContext } from '../../../types/academic'
import { replaceAccess, useAccess } from '../../../stores/authStore'
import { lookup, registerAccount, type Registration } from '../services/registrationApi'

const identitySchema = z.object({
  ci: z.string().trim().regex(/^[0-9]+$/),
  complemento: z.string().trim().regex(/^[a-zA-Z0-9]*$/),
})

export function RegisterPage() {
  const { register, handleSubmit, watch, setValue, reset, getValues } = useForm<Registration>({
    defaultValues: { ci: '', complemento: '', codigo: '', password: '', confirmar_password: '', acepta_terminos: false },
  })
  const [codes, setCodes] = useState<AcademicContext[]>([])
  const [step, setStep] = useState<'identity' | 'password' | 'terms' | 'done'>('identity')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [created, setCreated] = useState<AcademicContext | null>(null)
  const session = useAccess()
  const selected = watch('codigo')

  async function submit(values: Registration) {
    if (busy) return
    setMessage('')
    setBusy(true)
    try {
      if (step === 'identity') {
        const identity = identitySchema.safeParse(values)
        if (!identity.success) { setMessage('Revisa el carnet y su complemento.'); return }
        const { codigos } = await lookup(identity.data)
        setCodes(codigos)
        setValue('codigo', codigos.length === 1 ? codigos[0].codigo : '')
        setStep('password')
      } else if (step === 'password') {
        if (!values.codigo) { setMessage('Selecciona un código.'); return }
        if (values.password !== values.confirmar_password) { setMessage('Las contraseñas deben coincidir.'); return }
        setStep('terms')
      } else if (step === 'terms') {
        const result = await registerAccount(values)
        if (result.access && result.usuario && result.codigos && result.expires_at) {
          replaceAccess({ expires_at: result.expires_at, access: result.access, usuario: result.usuario, contexto: result.contexto, codigos: result.codigos })
        }
        setCreated(result.contexto)
        reset()
        setCodes([])
        setStep('done')
      }
    } catch (error) { setMessage(readableError(error)) }
    finally { setBusy(false) }
  }

  function editIdentity() {
    const { ci, complemento } = getValues()
    reset({ ci, complemento, codigo: '', password: '', confirmar_password: '', acepta_terminos: false })
    setCodes([])
    setMessage('')
    setStep('identity')
  }

  if (step === 'done' && created) return <>
    <h1>Cuenta creada correctamente</h1><p>{created.carrera} · {created.codigo}</p>
    <Link className="action" to={session ? "/inicio" : "/acceso"} state={{ codigo: created.codigo }}>{session ? "Ir a Inicio" : "Continuar al acceso"}</Link>
  </>

  return <form onSubmit={handleSubmit(submit)}>
    <h1>{step === 'terms' ? 'Términos y condiciones' : 'Regístrate'}</h1>
    <fieldset disabled={busy}>
      {step === 'identity' && <>
        <label>Carnet de identidad<input required maxLength={50} inputMode="numeric" autoComplete="off" {...register('ci')} /></label>
        <label>Complemento (opcional)<input maxLength={49} {...register('complemento')} /></label>
      </>}
      {step === 'password' && <>
        <button type="button" className="secondary" onClick={editIdentity}>Cambiar carnet</button>
        <fieldset><legend>Selecciona uno de tus códigos para crear tu cuenta</legend>
          {codes.map(code => <label className="choice" key={code.codigo}><input type="radio" required value={code.codigo} {...register('codigo')} />
            {code.carrera} · {code.codigo}</label>)}
        </fieldset>
        <label>Contraseña<input disabled={!selected} type="password" autoComplete="new-password" required minLength={8} maxLength={256} {...register('password')} /></label>
        <label>Confirmar contraseña<input disabled={!selected} type="password" autoComplete="new-password" required maxLength={256} {...register('confirmar_password')} /></label>
      </>}
      {step === 'terms' && <>
        <details open><summary>Consultar referencia provisional de desarrollo</summary>
          <p>Esta demostración usa un registro académico ficticio. El equipo tiene pendiente aprobar el texto definitivo de los términos de SKRIMAL.</p>
        </details>
        <label className="choice"><input required type="checkbox" {...register('acepta_terminos')} />Acepto los términos provisionales de esta demostración.</label>
        <button className="secondary" type="button" onClick={() => { setValue('acepta_terminos', false); setStep('password'); setMessage('') }}>Volver</button>
      </>}
      {message && <p role="alert">{message}</p>}
      <button type="submit">{busy ? 'Procesando…' : step === 'identity' ? 'Buscar mis códigos' : step === 'terms' ? 'Crear cuenta' : 'Continuar'}</button>
    </fieldset>
    <Link to="/acceso">Ya tengo una cuenta</Link>
  </form>
}
