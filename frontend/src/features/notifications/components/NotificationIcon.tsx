import type { NotificationKind } from '../../../types/notifications'

/** Íconos del mockup: herramientas para avisos generales, globo para materias y calendario para recordatorios. */
export function NotificationIcon({ kind }: { kind: NotificationKind }) {
  if (kind === 'alerta_faltas') {
    return <svg viewBox="0 0 48 48" aria-hidden="true" className="notification-icon">
      <path d="M24 4 2 43h44Zm-2.5 14h5l-.8 13h-3.4ZM24 34.5a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6Z" fillRule="evenodd" />
    </svg>
  }
  if (kind === 'general') {
    return <svg viewBox="0 0 48 48" aria-hidden="true" className="notification-icon">
      <path d="M30 6a9 9 0 0 0-8.6 11.7L7 32.1a4 4 0 0 0 5.7 5.7l14.4-14.4A9 9 0 0 0 39 15.6l-5.3 5.3-6.2-1.3-1.3-6.2L31.5 8A9 9 0 0 0 30 6Z" />
      <path d="m26 30 10 10a3.5 3.5 0 0 0 5-5L31 25Zm-15-22 6 6-2.5 2.5-6-6-2.5-4 1-1Z" />
    </svg>
  }
  if (kind === 'recordatorio_examen') {
    return <svg viewBox="0 0 48 48" aria-hidden="true" className="notification-icon">
      <path d="M14 4h4v5h12V4h4v5h6a3 3 0 0 1 3 3v29a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3h6Zm-5 14v22h30V18Z" />
      <path d="M13 23h6v6h-6Zm10 0h6v6h-6Zm10 0h6v6h-6Zm-20 9h6v6h-6Zm10 0h6v6h-6Z" />
    </svg>
  }
  return <svg viewBox="0 0 48 48" aria-hidden="true" className="notification-icon">
    <path d="M24 5C12.4 5 3 12.8 3 22.5c0 5.2 2.7 9.9 7 13.1L8 44l9.6-5.3c2 .5 4.2.8 6.4.8 11.6 0 21-7.8 21-17.5S35.6 5 24 5Z" />
    <circle cx="14" cy="22.5" r="3" fill="#fff" /><circle cx="24" cy="22.5" r="3" fill="#fff" /><circle cx="34" cy="22.5" r="3" fill="#fff" />
  </svg>
}
