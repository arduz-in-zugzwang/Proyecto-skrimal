import { useAcademicContext } from '../../../stores/academicContextStore'

export function HomePage() {
  const context = useAcademicContext()
  return <><h1>Inicio</h1><section className="panel">
    <h2>{context?.carrera}</h2><p>Código académico · {context?.codigo}</p><p>Malla · {context?.malla}</p>
  </section></>
}
