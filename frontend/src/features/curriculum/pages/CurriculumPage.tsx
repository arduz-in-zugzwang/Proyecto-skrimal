import '../styles/curriculum.css'
import { useQuery } from '@tanstack/react-query'
import { readableError } from '../../../api/client'
import { useAcademicContext } from '../../../stores/academicContextStore'
import { useAccess } from '../../../stores/authStore'
import { CurriculumBoard } from '../components/CurriculumBoard'
import { getActiveCurriculum } from '../services/curriculumApi'

export function CurriculumPage() {
  const context = useAcademicContext()
  const userId = useAccess()?.usuario.id
  const curriculum = useQuery({
    queryKey: ['active-curriculum', userId, context?.codigo],
    queryFn: ({ signal }) => getActiveCurriculum(signal),
    enabled: userId != null && !!context,
  })

  return <section className="curriculum-page">
    {context && curriculum.isPending && <p className="curriculum-status" role="status">Cargando tu malla curricular…</p>}
    {curriculum.isError && <div className="curriculum-error" role="alert">
      <p>{readableError(curriculum.error)}</p>
      <button type="button" onClick={() => void curriculum.refetch()}>Reintentar</button>
    </div>}
    {!context && <p className="curriculum-status">No se encontró una carrera académica activa.</p>}

    {userId != null && context && curriculum.data && <>
      <div className="curriculum-toolbar">
        <button type="button" className="curriculum-future-action" disabled title="Disponible en una próxima etapa">
          Descargar malla en PDF
        </button>
        <h2>{curriculum.data.carrera.nombre}</h2>
        <button type="button" className="curriculum-future-action" disabled title="Disponible en una próxima etapa">
          Ver mi trayectoria
        </button>
      </div>

      <CurriculumBoard
        key={`${userId}:${context.codigo}`}
        userId={userId}
        activeCode={context.codigo}
        semesters={curriculum.data.semestres}
        prerequisites={curriculum.data.prerrequisitos}
      />

      <div className="curriculum-bottom-action">
        <button type="button" className="curriculum-future-action" disabled title="Disponible en una próxima etapa">
          Ver simulaciones
        </button>
      </div>
    </>}
  </section>
}
