import '../styles/notifications.css'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { authenticatedGet } from '../../../api/authenticated'
import { readableError } from '../../../api/client'
import { endpoints } from '../../../api/endpoints'
import { useAcademicContext } from '../../../stores/academicContextStore'
import type { NotificationKind, StudentNotification } from '../../../types/notifications'
import { NotificationIcon } from '../components/NotificationIcon'

const KIND_LABELS: Record<NotificationKind, string> = {
  general: 'Anuncio general',
  anuncio_materia: 'Anuncio de materia',
  recordatorio_examen: 'Recordatorio de evaluación',
  alerta_faltas: 'Alerta de faltas',
}

const dateFormat = new Intl.DateTimeFormat('es-BO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

function readableDate(isoDate: string) {
  return dateFormat.format(new Date(`${isoDate}T00:00:00Z`))
}

/** Texto del recordatorio: 'Es hoy', 'Es mañana' o 'Faltan 5 días', con la fecha. */
function reminderText(item: StudentNotification) {
  const when = item.dias === 0 ? 'Es hoy' : item.dias === 1 ? 'Es mañana' : `Faltan ${item.dias} días`
  return `${when}: ${readableDate(item.fecha)}.`
}

function NotificationCard({ item }: { item: StudentNotification }) {
  const [open, setOpen] = useState(false)
  const content = item.tipo === 'recordatorio_examen' ? reminderText(item) : item.mensaje
  const label = KIND_LABELS[item.tipo] + (item.tipo === 'anuncio_materia' && item.materia ? ` · ${item.materia}` : '')
  return <li className={`notification-card is-${item.tipo}`}>
    <NotificationIcon kind={item.tipo} />
    <div className="notification-body">
      <span className="notification-kind">{label}</span>
      <strong>{item.titulo}</strong>
      <p className={open ? 'is-open' : undefined}>{content}</p>
    </div>
    <button type="button" className="notification-toggle" aria-expanded={open}
            aria-label={open ? `Contraer «${item.titulo}»` : `Ver completo «${item.titulo}»`}
            onClick={() => setOpen(!open)}>›</button>
  </li>
}

export function NotificationsPage() {
  const context = useAcademicContext()
  const notifications = useQuery({
    queryKey: ['notifications', context?.codigo],
    queryFn: ({ signal }) => authenticatedGet<StudentNotification[]>(endpoints.notifications, signal),
    enabled: Boolean(context),
    refetchOnWindowFocus: 'always',
  })

  return <section className="notifications-page">
    {notifications.isPending && <p className="notifications-status" role="status">Cargando notificaciones…</p>}
    {notifications.isError && <div className="notifications-status" role="alert">
      <p>{readableError(notifications.error)}</p>
      <button type="button" onClick={() => void notifications.refetch()}>Reintentar</button>
    </div>}
    {notifications.data?.length === 0 && <p className="notifications-status">No tienes notificaciones por ahora.</p>}
    {notifications.data && notifications.data.length > 0 && <ul className="notifications-list" aria-label="Notificaciones">
      {notifications.data.map(item => <NotificationCard key={item.id} item={item} />)}
    </ul>}
  </section>
}
