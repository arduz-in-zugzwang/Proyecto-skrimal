import { useEffect, useRef, useState } from 'react'
import { authenticatedGet } from '../../../api/authenticated'
import { readableError } from '../../../api/client'

interface Dates {
  minimum: string
  maximum: string
  partials: { number: number; date: string | null; editable: boolean }[]
}

export function CourseDates({ attemptId, onBack }: { attemptId: number; onBack: () => void }) {
  const [data, setData] = useState<Dates | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const path = `/academic-records/enrollments/${attemptId}/dates/`
  async function load() {
    controller.current?.abort()
    const task = new AbortController()
    controller.current = task
    setBusy(true)
    setError('')
    try {
      const result = await authenticatedGet<Dates>(path, task.signal)
      if (!task.signal.aborted) setData(result)
    } catch (err) {
      if (!task.signal.aborted) setError(readableError(err))
    } finally {
      if (!task.signal.aborted) setBusy(false)
    }
  }
  useEffect(() => { void load(); return () => controller.current?.abort() }, [attemptId])

  async function save() {
    const task = new AbortController()
    controller.current = task
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      const result = await authenticatedGet<Dates>(path, task.signal, {
        method: 'PATCH', body: JSON.stringify({ dates: draft }),
      })
      if (!task.signal.aborted) { setData(result); setDraft({}); setSaved(true) }
    } catch (err) {
      if (!task.signal.aborted) setError(readableError(err))
    } finally {
      if (!task.signal.aborted) setBusy(false)
    }
  }
  return <section className="course-dates" aria-label="Fechas de parciales">
    <button type="button" onClick={onBack}>← Volver al historial</button>
    <h3>Ingresar fechas</h3>
    <p>Solo puedes programar parciales pendientes. Fechas desde hoy, dentro del período académico, en America/La_Paz.</p>
    {error && <p role="alert">{error}</p>}
    {!data && !busy && <button type="button" onClick={() => void load()}>Reintentar</button>}
    {busy && <p role="status">Procesando fechas…</p>}
    {data && <form onSubmit={event => { event.preventDefault(); void save() }}>
      <div className="course-date-fields">{data.partials.map(item => <label key={item.number}>
        Parcial {item.number}
        <input type="date" aria-label={`Fecha del parcial ${item.number}`}
          disabled={!item.editable || busy} min={data.minimum} max={data.maximum}
          value={draft[item.number] ?? item.date ?? ''}
          onChange={event => {
            const value = event.target.value
            setSaved(false)
            setDraft(previous => {
              const next = { ...previous }
              if (!value || value === item.date) delete next[item.number]
              else next[item.number] = value
              return next
            })
          }} />
        {!item.editable && <small>No disponible para editar</small>}
      </label>)}</div>
      <button type="submit" disabled={busy || !Object.keys(draft).length}>Guardar fechas</button>
    </form>}
    {saved && <p role="status">Fechas guardadas correctamente.</p>}
  </section>
}
