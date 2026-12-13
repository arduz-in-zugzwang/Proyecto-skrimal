export type NotificationKind = 'general' | 'anuncio_materia' | 'recordatorio_examen' | 'alerta_faltas'

export interface StudentNotification {
  id: string
  tipo: NotificationKind
  titulo: string
  mensaje: string
  materia: string | null
  /** Fecha de publicación del anuncio o fecha de la evaluación (AAAA-MM-DD). */
  fecha: string
  /** Solo en recordatorios: días que faltan para la evaluación. */
  dias: number | null
}
