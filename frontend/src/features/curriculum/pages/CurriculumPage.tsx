import '../styles/curriculum.css'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../../api/client'
import { authenticatedGetBlob } from '../../../api/authenticated'
import { endpoints } from '../../../api/endpoints'
import { readableError } from '../../../api/client'
import { useAcademicContext } from '../../../stores/academicContextStore'
import { useAccess } from '../../../stores/authStore'
import { CurriculumBoard } from '../components/CurriculumBoard'
import { getPersonalCurriculum } from '../services/curriculumApi'

export function CurriculumPage() {
  const context = useAcademicContext()
  const userId = useAccess()?.usuario.id
  const [pdfMessage, setPdfMessage] = useState('')
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const pdfDialog = useRef<HTMLDialogElement>(null)
  const curriculum = useQuery({
    queryKey: ['personal-curriculum', userId, context?.codigo],
    queryFn: ({ signal }) => getPersonalCurriculum(signal),
    enabled: userId != null && !!context,
  })

  useEffect(() => {
    const dialog = pdfDialog.current
    if (!pdfUrl || !dialog) return
    dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
      URL.revokeObjectURL(pdfUrl)
    }
  }, [pdfUrl])

  async function openOfficialPdf() {
    if (pdfBusy) return
    setPdfBusy(true)
    setPdfMessage('')
    try {
      const blob = await authenticatedGetBlob(endpoints.officialCurriculumPdf, new AbortController().signal)
      if (blob.type !== 'application/pdf') throw new Error('La respuesta no es un PDF válido.')
      setPdfUrl(URL.createObjectURL(blob))
    } catch (error) {
      setPdfMessage(error instanceof ApiError && error.status === 404
        ? 'El PDF oficial de esta malla curricular no está disponible.'
        : error instanceof Error ? error.message : 'No se pudo abrir el PDF oficial.')
    } finally {
      setPdfBusy(false)
    }
  }

  function closePdf() {
    setPdfUrl(null)
  }

  return <section className="curriculum-page">
    {context && curriculum.isPending && <p className="curriculum-status" role="status">Cargando tu malla curricular…</p>}
    {curriculum.isError && <div className="curriculum-error" role="alert">
      <p>{readableError(curriculum.error)}</p>
      <button type="button" onClick={() => void curriculum.refetch()}>Reintentar</button>
    </div>}
    {!context && <p className="curriculum-status">No se encontró una carrera académica activa.</p>}

    {userId != null && context && curriculum.data && <>
      <div className="curriculum-toolbar">
        <button type="button" className="curriculum-future-action" disabled={pdfBusy} onClick={() => void openOfficialPdf()}>
          {pdfBusy ? 'Cargando cartilla…' : 'Ver malla curricular original'}
        </button>
        <h2>{curriculum.data.malla.nombre}</h2>
        <Link className="curriculum-future-action" to="/mi-carrera/trayectoria">Ver mi trayectoria</Link>
      </div>
      {pdfMessage && <p className="curriculum-status" role="status">{pdfMessage}</p>}

      <dialog ref={pdfDialog} className="curriculum-pdf-overlay" aria-label="Cartilla oficial de la malla"
        onCancel={closePdf}>
      {pdfUrl && <div className="curriculum-pdf-dialog">
          <header className="curriculum-pdf-header">
            <h2>Cartilla oficial · {curriculum.data.carrera.nombre}</h2>
            <button type="button" className="curriculum-pdf-close" onClick={closePdf} aria-label="Cerrar cartilla">×</button>
          </header>
          <iframe src={pdfUrl} title="Cartilla oficial de la malla curricular" />
      </div>}
      </dialog>

      <CurriculumBoard
        key={`${userId}:${context.codigo}`}
        detailContext={{ userId, activeCode: context.codigo }}
        semesters={curriculum.data.semestres}
        prerequisites={curriculum.data.prerrequisitos}
      />
    </>}

    {context && <div className="curriculum-bottom-action">
      <Link className="curriculum-future-action curriculum-simulations-link" to="/mi-carrera/simulaciones">Ver simulaciones</Link>
    </div>}
  </section>
}
