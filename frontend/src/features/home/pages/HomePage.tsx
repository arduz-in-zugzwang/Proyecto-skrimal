import './homePage.css'
import { useAcademicContext } from '../../../stores/academicContextStore'
import { Link } from 'react-router-dom'

export function HomePage() {
  const context = useAcademicContext()
  return <><h1>Inicio</h1><section className="panel home-career-panel">
    <h2>{context?.carrera}</h2><p>Código académico · {context?.codigo}</p><p>Malla · {context?.malla}</p>
    <Link className="action" to="/mi-carrera">Ver mi carrera</Link>
  </section></>
}
