import { useQuery } from '@tanstack/react-query'
import { authenticatedGet } from '../../../api/authenticated'
import { endpoints } from '../../../api/endpoints'
import { useAcademicContext } from '../../../stores/academicContextStore'
import type { AcademicContext } from '../../../types/academic'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAccess } from '../../../stores/authStore'
import { switchCareer } from '../../auth/services/sessionApi'
import { readableError } from '../../../api/client'

export function SwitchCareerPage() {
  const session = useAccess()
  const context = useAcademicContext()
  const options = useQuery({
    queryKey: ['student-codes', session?.usuario.id, context?.codigo],
    queryFn: ({ signal }) => authenticatedGet<{codigos: AcademicContext[]}>(endpoints.codes, signal),
    enabled: Boolean(session && context),
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  return <><h1>Elige tu carrera</h1>
    {options.isPending && <p role="status">Cargando carreras…</p>}
    {options.error && <p role="alert">{readableError(options.error)} <button onClick={() => options.refetch()}>Reintentar</button></p>}
    {options.data?.codigos.map(code => <button key={code.codigo} className="career-card" disabled={busy}
      aria-pressed={code.codigo === context?.codigo}
      onClick={async () => {
        setBusy(true); setError('')
        try { await switchCareer(code.codigo); navigate('/inicio', { replace: true }) }
        catch (err) { setError(readableError(err)) }
        finally { setBusy(false) }
      }}><strong>{code.carrera}</strong><span>{code.codigo}</span></button>)}
    {busy && <p role="status">Cargando carrera…</p>}{error && <p role="alert">{error}</p>}</>
}
