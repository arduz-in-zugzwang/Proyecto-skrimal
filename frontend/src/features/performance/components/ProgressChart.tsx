import type { ChartPoint } from '../utils/performance'

export interface ChartLine {
  name: string
  points: ChartPoint[]
  official?: boolean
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
export function ProgressChart({ lines }: { lines: ChartLine[] }) {
  const labels = [...new Set(lines.flatMap(line => line.points.map(point => point.label)))]
  const max = Math.max(6, ...lines.flatMap(line => line.points.map(point => point.value)))
  const top = Math.ceil(max / 6) * 6
  const ticks = Array.from({ length: 5 }, (_, index) => (top / 4) * index)
  const x = (label: string) => PAD.left + (labels.length < 2 ? 0 : labels.indexOf(label) * (WIDTH - PAD.left - PAD.right) / (labels.length - 1))
  const y = (value: number) => HEIGHT - PAD.bottom - value * (HEIGHT - PAD.top - PAD.bottom) / top
  const styled = lines.map((line, index) => ({
    ...line,
    ...(line.official ? { color: '#1f3a5f', dash: undefined } : SIMULATION_STYLES[(index - 1) % SIMULATION_STYLES.length]),
  }))
  const summary = styled.map(line => `${line.name}: ${line.points.map(p => `${p.label} ${p.value}`).join(', ')}`).join('. ')

  return <figure className="progress-chart">
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`Materias aprobadas acumuladas. ${summary}`}>
      <text x={PAD.left + 6} y={20} className="progress-chart-title">Materias aprobadas acumuladas</text>
      {ticks.map(tick => <g key={tick}>
        <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} className="progress-chart-grid" />
        <text x={PAD.left - 10} y={y(tick) + 4} textAnchor="end">{Math.round(tick)}</text>
      </g>)}
      {labels.map(label => <text key={label} x={x(label)} y={HEIGHT - 10} textAnchor="middle">{label}</text>)}
      {styled.map(line => <g key={line.name}>
        <polyline fill="none" stroke={line.color} strokeWidth={line.official ? 3.5 : 2.5} strokeDasharray={line.dash}
                  strokeLinecap="round" points={line.points.map(point => `${x(point.label)},${y(point.value)}`).join(' ')} />
        {line.points.map(point => <circle key={point.label} cx={x(point.label)} cy={y(point.value)} r={3.5} fill={line.color}>
          <title>{`${line.name} · ${point.label}: ${point.value} materias aprobadas`}</title>
        </circle>)}
      </g>)}
    </svg>
    <figcaption className="progress-chart-legend">
      {styled.map(line => <span key={line.name}>
        <svg width="34" height="10" aria-hidden="true">
          <line x1="2" x2="32" y1="5" y2="5" stroke={line.color} strokeWidth={line.official ? 3.5 : 2.5} strokeDasharray={line.dash} />
        </svg>
        {line.name}
      </span>)}
    </figcaption>
  </figure>
}
