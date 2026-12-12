import { useEffect, useRef, useState } from 'react'
import type { CourseDetail } from '../../types/curriculum'
import { authenticatedGet } from '../../api/authenticated'
import { readableError } from '../../api/client'
import { savedGradeScenario, type SavedGradeScenario } from './simulationStorage'

export function SimulationGradePanel({ detail, saved, onChange }: {
  detail: CourseDetail
  saved?: SavedGradeScenario | null
  onChange: (value: SavedGradeScenario | null) => void
}) {
  const latest = detail.intentos[0]
  const grade = latest?.calificacion
  const keys = ['parcial_1', 'parcial_2', 'examen_final'] as const
  const recorded = keys.map(key => grade?.notas[key] ?? null)
  const finished = detail.intentos.some(item => ['aprobado', 'convalidado', 'suficiencia'].includes(item.estado_registrado)) ||
    (!!latest && (latest.estado_registrado !== 'cursado' || grade?.notas.final != null))
  const editable = !finished && recorded.includes(null)
  const stale = !!saved && saved.recorded.some((value, index) => value !== recorded[index])
  const scenario = !stale && editable ? saved : null
  const [target, setTarget] = useState(String(saved?.target ?? 60))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  async function calculate(mode: SavedGradeScenario['mode']) {
    const objective = mode === 'target' ? Number(target) : mode === 'minimum' ? 60 : 100
    if (!target.trim() || !Number.isInteger(objective) || objective < 0 || objective > 100) {
      setError('Ingresa una nota entera entre 0 y 100.'); return
    }
    pending.current?.abort()
    const task = new AbortController()
    pending.current = task
    setBusy(true); setError('')
    try {
      const response = await authenticatedGet<unknown>(
        `/curriculum/active/courses/${detail.id}/target-grade/?mode=${mode}&target=${objective}`, task.signal)
      const result = savedGradeScenario.parse({ ...(response as object), mode, target: objective, recorded })
      if (!task.signal.aborted) { onChange(result); setTarget(String(objective)) }
    } catch (err) {
      if (!task.signal.aborted) setError(readableError(err))
    } finally {
      if (!task.signal.aborted) setBusy(false)
    }
  }
  return <section className="course-history" aria-label="Notas y escenario de simulación">
    <h3>Notas oficiales y simuladas</h3>
    {latest && <p>{latest.periodo.nombre} · Intento {latest.numero}</p>}
    <div className="official-mark"><span>Nota final oficial</span><strong>{grade?.notas.final ?? '—'}</strong></div>
    <table aria-label="Notas e inasistencias del intento">
      <thead><tr><th>Evaluación</th>{keys.map((key, index) => <th key={key}>Parcial {index + 1}</th>)}</tr></thead>
      <tbody><tr><th scope="row">Notas</th>{recorded.map((value, index) => <td key={index}>
        {value !== null ? value : scenario ? <span className="simulated-grade"><strong>{scenario.values[index]}</strong><small>Simulado</small></span> : '—'}
      </td>)}</tr>
        <tr><th scope="row">Faltas</th>{keys.map(key => <td key={key}>{grade?.faltas[key] ?? '—'}</td>)}</tr></tbody>
    </table>
    {editable && <>
      <div className="quick-grade-actions">
        <button type="button" disabled={busy} onClick={() => void calculate('minimum')}>Simular nota mínima final</button>
        <button type="button" disabled={busy} onClick={() => void calculate('maximum')}>Simular nota máxima final</button>
      </div>
      <label>Nota objetivo <input type="number" min="0" max="100" step="1" value={target}
        onChange={event => setTarget(event.target.value)} disabled={busy} /></label>
      <button type="button" disabled={busy} onClick={() => void calculate('target')}>Calcular nota objetivo</button>
      {busy && <p role="status">Calculando…</p>}
      {error && <p role="alert">{error}</p>}
    </>}
    {scenario && <div className="simulated-mark" role="status">
      Promedio final simulado: <strong>{scenario.average}</strong>
      {!scenario.possible && <p>No es posible alcanzar {scenario.target}. Se muestra el máximo alcanzable.</p>}
      <p>Azul = simulación. Las notas oficiales no se modifican.</p>
      <button type="button" onClick={() => onChange(null)}>Quitar cálculo simulado</button>
    </div>}
    {saved && (stale || finished) && <p role="status">El cálculo anterior se conserva como referencia
      (objetivo {saved.target}, promedio {saved.average}), pero hay datos oficiales actualizados. {editable ? 'Vuelve a calcular.' : 'Se muestran las notas oficiales.'}</p>}
    {editable && <p className="quick-grade-note">Este cálculo forma parte de la simulación. Guarda la simulación para conservarlo.</p>}
  </section>
}
