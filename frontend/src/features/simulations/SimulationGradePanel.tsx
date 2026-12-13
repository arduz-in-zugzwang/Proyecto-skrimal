import { useEffect, useRef, useState } from 'react'
import type { CourseDetail } from '../../types/curriculum'
import { authenticatedGet } from '../../api/authenticated'
import { readableError } from '../../api/client'
import { savedGradeScenario, type SavedGradeScenario } from './simulationStorage'
import { AcademicHistory } from '../curriculum/components/CourseDetailDialog'

export function SimulationGradePanel({ detail, saved, onChange }: {
  detail: CourseDetail
  saved?: SavedGradeScenario | null
  onChange: (value: SavedGradeScenario | null) => void
}) {
  return <AcademicHistory attempts={detail.intentos} renderGrades={(attempt, isLatest) =>
    <SimulationAttemptGrades key={attempt?.id ?? 'pending'} detail={detail} attempt={attempt}
      isLatest={isLatest} saved={saved} onChange={onChange} />} />
}

function SimulationAttemptGrades({ detail, attempt: latest, isLatest, saved, onChange }: {
  detail: CourseDetail
  attempt?: CourseDetail['intentos'][number]
  isLatest: boolean
  saved?: SavedGradeScenario | null
  onChange: (value: SavedGradeScenario | null) => void
}) {
  const grade = latest?.calificacion
  const keys = ['parcial_1', 'parcial_2', 'examen_final'] as const
  const recorded = keys.map(key => grade?.notas[key] ?? null)
  const finished = detail.intentos.some(item => ['aprobado', 'convalidado', 'suficiencia'].includes(item.estado_registrado)) ||
    (!!latest && (latest.estado_registrado !== 'cursado' || grade?.notas.final != null))
  const editable = isLatest && !finished && recorded.includes(null)
  const stale = !!saved && saved.recorded.some((value, index) => value !== recorded[index])
  const scenario = !stale && editable ? saved : null
  const [target, setTarget] = useState(String(saved?.target ?? 60))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const gradeInputs = useRef<Array<HTMLInputElement | null>>([])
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
  function saveManualGrade(index: number, rawValue: string) {
    if (!rawValue.trim()) return
    const value = Number(rawValue)
    if (!Number.isInteger(value) || value < 0 || value > 100) return
    const values = keys.map((_, i) => recorded[i] ?? scenario?.values[i] ?? 0)
    values[index] = value
    const manualIndexes = [...new Set([...(scenario?.manualIndexes ?? []), index])]
    onChange({ mode: 'manual', target: value, values, average: Math.floor((values.reduce((sum, item) => sum + item, 0) + 1) / 3), possible: true, recorded, manualIndexes })
    setError('')
  }
  return <>
    <table aria-label="Notas e inasistencias del intento">
      <thead><tr><th scope="col">Evaluación</th>{keys.map((key, index) => <th scope="col" key={key}>Parcial {index + 1}</th>)}</tr></thead>
      <tbody><tr><th scope="row">Notas</th>{recorded.map((value, index) => <td key={index}>
        {value !== null ? value : editable ? <span className="simulation-grade-control">
          <button type="button" className="simulation-grade-pencil" aria-label={`Editar nota hipotética de parcial ${index + 1}`}
            title="Editar nota simulada" onClick={() => gradeInputs.current[index]?.focus()}>
            <svg aria-hidden="true" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="m10.8 2.2 3 3L5.2 13.8l-3.5.7.7-3.5zM9.5 3.5l3 3" /></svg>
          </button>
          <input ref={element => { gradeInputs.current[index] = element }} aria-label={`Nota hipotética de parcial ${index + 1}`}
            type="number" min="0" max="100" step="1" placeholder="_"
            value={scenario && (scenario.mode !== 'manual' || scenario.manualIndexes?.includes(index)) ? scenario.values[index] : ''}
            onChange={event => { const next = event.target.value; if (next === '' || (/^\d{1,3}$/.test(next) && Number(next) <= 100)) saveManualGrade(index, next) }} />
        </span> : scenario && (scenario.mode !== 'manual' || scenario.manualIndexes?.includes(index))
          ? <span className="simulated-grade"><strong>{scenario.values[index]}</strong><small>Simulado</small></span>
          : '—'}
      </td>)}</tr>
        <tr><th scope="row">Faltas</th>{keys.map(key => <td key={key}>{grade?.faltas[key] ?? '—'}</td>)}</tr></tbody>
    </table>
    {editable && <>
      <div className="quick-grade-actions">
        <button type="button" disabled={busy} onClick={() => void calculate('minimum')}>Simular nota mínima final</button>
        <button type="button" disabled={busy} onClick={() => void calculate('maximum')}>Simular nota máxima final</button>
      </div>
      <label>Nota final objetivo <input type="number" min="0" max="100" step="1" value={target}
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
    {saved && isLatest && (stale || finished) && <p role="status">El cálculo anterior se conserva como referencia
      (objetivo {saved.target}, promedio {saved.average}), pero hay datos oficiales actualizados. {editable ? 'Vuelve a calcular.' : 'Se muestran las notas oficiales.'}</p>}
    {editable && <p className="quick-grade-note">Este cálculo forma parte de la simulación. Guarda la simulación para conservarlo.</p>}
  </>
}
