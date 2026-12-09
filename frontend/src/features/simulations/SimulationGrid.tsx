import type { CSSProperties } from 'react'
import { getAreaColor } from '../curriculum/utils/areaColors'
import type { Simulation } from './simulationStorage'

export function SimulationGrid({ simulation }: { simulation: Simulation }) {
  return <div className="simulation-preview" aria-hidden="true"
    style={{ '--semesters': simulation.semesters.length } as CSSProperties}>
    {simulation.semesters.map(semester => <div className="simulation-column" key={semester}>
      {simulation.courses.filter(course => course.semester === semester).map(course => {
        const value = course.hypothetical ?? course.official?.nota_final
        return <span key={course.id} className={value == null ? 'simulation-cell' : 'simulation-cell has-grade'}
          style={{ backgroundColor: getAreaColor(course.area) }} />
      })}
    </div>)}
  </div>
}
