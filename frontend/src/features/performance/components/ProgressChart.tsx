import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router-dom'
import type { ChartPoint } from '../utils/performance'

export interface ChartLine {
  id: string
  name: string
  points: ChartPoint[]
  official?: boolean
  changed?: boolean
}

const WIDTH = 760
const HEIGHT = 250
const PAD = { top: 34, right: 24, bottom: 34, left: 42 }
const SIMULATION_STYLES = [
  { color: '#0f7b5f', dash: '8 6' },
  { color: '#a0521c', dash: '2 6' },
  { color: '#6f5bd6', dash: '12 4 2 4' },
  { color: '#b3261e', dash: '4 4' },
]

/** Gráfico de líneas "Materias aprobadas acumuladas": avance oficial y simulaciones. */
export function ProgressChart({ lines, total }: { lines: ChartLine[]; total: number }) {
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const tooltipId = useId()
  const [active, setActive] = useState<{
    lineId: string; label: string; target: SVGCircleElement; left: number; top: number; above: boolean; shared: boolean
  } | null>(null)
  function inspect(target: SVGCircleElement, lineId: string, label: string, shared = false) {
    const rect = target.getBoundingClientRect()
    const above = rect.top + rect.height / 2 > window.innerHeight / 2
    setActive({ target, lineId, label, shared, above, left: rect.left + rect.width / 2,
      top: above ? rect.top - 8 : rect.bottom + 8 })
  }
  useEffect(() => {
    if (!active) return
    const close = () => setActive(null)
    const outside = (event: PointerEvent) => { if (event.target !== active.target) close() }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [active])
  const simulations = lines.filter(line => !line.official).sort((a, b) => Number(!!a.changed) - Number(!!b.changed))
  const styled = lines.filter(line => line.official || line.points.length).map((line, index) => ({
    ...line,
    ...(line.official ? { color: '#1f3a5f', dash: undefined } : SIMULATION_STYLES[(index - 1) % SIMULATION_STYLES.length]),
  })).filter(line => line.official || selectedIds.includes(line.id))
  const labels = [...new Set(styled.flatMap(line => line.points.map(point => point.label)))]
  const max = Math.max(6, ...styled.flatMap(line => line.points.map(point => point.value)))
  const step = Math.ceil(max / 4)
  const top = step * 4
  const ticks = Array.from({ length: 5 }, (_, index) => step * index)
  const x = (label: string) => PAD.left + (labels.length < 2 ? 0 : labels.indexOf(label) * (WIDTH - PAD.left - PAD.right) / (labels.length - 1))
  const y = (value: number) => HEIGHT - PAD.bottom - value * (HEIGHT - PAD.top - PAD.bottom) / top
  const summary = styled.map(line => `${line.name}: ${line.points.map(p => `${p.label} ${p.value}`).join(', ')}`).join('. ')
  const point = styled.find(line => line.id === active?.lineId)?.points.find(p => p.label === active?.label)
  const consulted = point && active ? styled.filter(line => line.id === active.lineId ||
    (active.shared && line.points.some(p => p.label === point.label && p.value === point.value))) : []

  return <figure className="progress-chart">
    <header className="progress-chart-header">
      <h3>Trayectoria académica</h3>
      {simulations.length ? <details className="progress-chart-selector">
        <summary>Simulaciones</summary>
        <div className="progress-chart-options">
          {simulations.map(({ id, name, changed }) => <label key={id}>
            <input type="checkbox" checked={selectedIds.includes(id)} onChange={({ target }) => {
              const checked = target.checked
              setSelectedIds(ids => checked ? [...ids, id] : ids.filter(selected => selected !== id))
            }} />
            <span>{name}{changed && <small className="progress-chart-changed"> · Desactualizada</small>}</span>
          </label>)}
          {simulations.some(line => line.changed) && <p>Tus datos académicos han cambiado. Te recomendamos revisar esta simulación</p>}
          <Link to="/mi-carrera/simulaciones">Ver simulaciones</Link>
        </div>
      </details> : <p className="progress-chart-empty"><Link to="/mi-carrera/simulaciones">Crea una simulación</Link> para comparar tu trayectoria.</p>}
    </header>
    <div className="progress-chart-plot">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label={`Materias aprobadas acumuladas. ${summary}`}>
        <text x={PAD.left + 6} y={20} className="progress-chart-title">Materias aprobadas acumuladas</text>
        {ticks.map(tick => <g key={tick}>
          <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} className="progress-chart-grid" />
          <text x={PAD.left - 10} y={y(tick) + 4} textAnchor="end">{tick}</text>
        </g>)}
        {labels.map(label => <text key={label} x={x(label)} y={HEIGHT - 10} textAnchor="middle">{label}</text>)}
        {styled.map(line => <g key={line.id}>
          <polyline fill="none" stroke={line.color} strokeWidth={line.official ? 3.5 : 2.5} strokeDasharray={line.dash}
                    strokeLinecap="round" points={line.points.map(point => `${x(point.label)},${y(point.value)}`).join(' ')} />
          {line.points.map(point => <circle key={point.label} cx={x(point.label)} cy={y(point.value)} r={3.5} fill={line.color}
            stroke="transparent" strokeWidth={14} tabIndex={0} role="button"
            aria-label={`${line.name} · ${point.label} · ${point.value} acreditadas`}
            aria-describedby={active?.lineId === line.id && active.label === point.label ? tooltipId : undefined}
            onPointerEnter={e => { if (e.pointerType !== 'touch') inspect(e.currentTarget, line.id, point.label, true) }}
            onPointerLeave={e => { if (e.pointerType !== 'touch') setActive(null) }}
            onFocus={e => inspect(e.currentTarget, line.id, point.label)}
            onBlur={() => setActive(null)} onClick={e => inspect(e.currentTarget, line.id, point.label, true)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                inspect(e.currentTarget, line.id, point.label)
              }
            }} />)}
        </g>)}
      </svg>
    </div>
    <figcaption className="progress-chart-legend">
      {styled.map(line => <span key={line.id}>
        <svg width="34" height="10" aria-hidden="true">
          <line x1="2" x2="32" y1="5" y2="5" stroke={line.color} strokeWidth={line.official ? 3.5 : 2.5} strokeDasharray={line.dash} />
        </svg>
        {line.name}
      </span>)}
    </figcaption>
    {active && point && <div id={tooltipId} role="tooltip" className="progress-chart-tooltip"
      style={{ left: `clamp(.5rem, ${active.left}px - 9rem, 100vw - 18.5rem)`, top: active.top,
        transform: active.above ? 'translateY(-100%)' : undefined }}>
      <div>Período · {point.label}</div>
      <div>{point.value} acreditadas · {point.value <= total ? `${total - point.value} pendientes` : 'Pendientes no disponibles'}</div>
      <div>{total && point.value <= total ? (100 * point.value / total).toLocaleString('es-BO', { maximumFractionDigits: 2 }) + ' % de avance' : 'Avance sin porcentaje'}</div>
      {consulted.map(line => {
        const end = line.points.find(p => p.completesPlan && p.value === total)
        return <div className="progress-tooltip-line" key={line.id}>
          <strong>{line.official ? line.name : `Proyección · ${line.name}`}</strong>
          {!line.official && <div>Finalización estimada · {end ? end.label :
            (line.points.at(-1)?.value ?? 0) < total ? 'Plan incompleto' : 'Fecha no disponible'}</div>}
        </div>
      })}
    </div>}
  </figure>
}
