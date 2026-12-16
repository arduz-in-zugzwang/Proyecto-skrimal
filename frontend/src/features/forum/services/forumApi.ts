import { authenticatedGet } from '../../../api/authenticated'
import { endpoints } from '../../../api/endpoints'
import type { ForumComment, ForumCourse, ForumPost, ForumPostDetail } from '../../../types/forum'

export function getForumCourses(signal: AbortSignal) {
  return authenticatedGet<ForumCourse[]>('/forum/courses/', signal)
}

export function createForumPost(data: { materia: number; titulo: string; contenido: string }, signal: AbortSignal) {
  return authenticatedGet<ForumPost>(endpoints.forumPosts, signal, { method: 'POST', body: JSON.stringify(data) })
}

export function getForumPosts(courseName: string, signal: AbortSignal) {
  const query = courseName ? '?materia=' + encodeURIComponent(courseName) : ''
  return authenticatedGet<ForumPost[]>(endpoints.forumPosts + query, signal)
}

export function getMyForumPosts(signal: AbortSignal) {
  return authenticatedGet<ForumPost[]>(endpoints.forumPosts + 'mine/', signal)
}

export function editForumPost(id: number, data: Partial<{ titulo: string; contenido: string; materia: number }>, signal: AbortSignal) {
  return authenticatedGet<ForumPost>(endpoints.forumPosts + id + '/', signal,
    { method: 'PATCH', body: JSON.stringify(data) })
}

export function deleteForumPost(id: number, signal: AbortSignal) {
  return authenticatedGet<void>(endpoints.forumPosts + id + '/', signal, { method: 'DELETE' })
}

export function getForumPost(id: string, signal: AbortSignal, mine = false) {
  return authenticatedGet<ForumPostDetail>(endpoints.forumPosts + id + '/' + (mine ? '?mis_comentarios=1' : ''), signal)
}

export function createForumComment(id: string, contenido: string, signal: AbortSignal, parent?: number) {
  return authenticatedGet<ForumComment>(endpoints.forumPosts + id + '/comments/', signal,
    { method: 'POST', body: JSON.stringify({ contenido, ...(parent ? { parent } : {}) }) })
}

const dateFormat = new Intl.DateTimeFormat('es-BO', { day: 'numeric', month: 'long', year: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('es-BO', { hour: '2-digit', minute: '2-digit', hour12: false })

/** '2026-11-25T18:55:00Z' -> 'Publicado el 25 de noviembre de 2026 a las 14:55' */
export function publishedOn(value: string) {
  const date = new Date(value)
  return `Publicado el ${dateFormat.format(date)} a las ${timeFormat.format(date)}`
}
