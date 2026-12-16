import '../styles/forum.css'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAcademicContext } from '../../../stores/academicContextStore'
import { useAccess } from '../../../stores/authStore'
import { readableError } from '../../../api/client'
import { createForumPost, editForumPost, getForumCourses } from '../services/forumApi'
import type { ForumPost } from '../../../types/forum'

export function CreatePostPage({ post, onCancel, onSaved }: {
  post?: ForumPost
  onCancel?: () => void
  onSaved?: () => Promise<void>
} = {}) {
  const context = useAcademicContext()
  const userId = useAccess()?.usuario.id
  return <CreatePostForm key={`${userId}:${context?.codigo}:${post?.id ?? 'new'}`} post={post} onCancel={onCancel} onSaved={onSaved} />
}

function CreatePostForm({ post, onCancel, onSaved }: { post?: ForumPost; onCancel?: () => void; onSaved?: () => Promise<void> }) {
  const context = useAcademicContext()
  const userId = useAccess()?.usuario.id
  const navigate = useNavigate()
  const client = useQueryClient()
  const [course, setCourse] = useState(post ? String(post.materia.id) : '')
  const [title, setTitle] = useState(post?.titulo ?? '')
  const [content, setContent] = useState(post?.contenido ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const courses = useQuery({
    queryKey: ['forum-courses', userId, context?.codigo],
    queryFn: ({ signal }) => getForumCourses(signal), enabled: !!context,
  })
  const titleValue = title.trim()
  const contentValue = content.trim()
  const courseValue = Number(course)
  const titleValid = post
    ? (post.titulo === null ? titleValue === '' || titleValue.length >= 10 : titleValue.length >= 10)
    : titleValue.length >= 10
  const contentValid = contentValue.length >= 10 && contentValue.length <= 40000
  const changes: Partial<{ materia: number; titulo: string; contenido: string }> = {}
  if (post) {
    if (courseValue !== post.materia.id) changes.materia = courseValue
    if (titleValue !== (post.titulo ?? '')) changes.titulo = titleValue
    if (contentValue !== post.contenido) changes.contenido = contentValue
  }
  const valid = !!course && titleValid && titleValue.length <= 250 && contentValid && (!post || Object.keys(changes).length > 0)
  async function publish() {
    if (!valid || pending.current) return
    const task = new AbortController()
    pending.current = task
    setBusy(true); setError('')
    try {
      if (post) {
        await editForumPost(post.id, changes, task.signal)
      } else {
        await createForumPost({ materia: courseValue, titulo: titleValue, contenido: contentValue }, task.signal)
      }
      if (task.signal.aborted) return
      await client.invalidateQueries({ queryKey: ['forum-posts'] })
      await client.invalidateQueries({ queryKey: ['forum-posts-mine', userId] })
      if (post) await client.invalidateQueries({ queryKey: ['forum-post', userId, context?.codigo, String(post.id)] })
      if (onSaved) await onSaved()
      else navigate('/foro', { replace: true, state: { published: true } })
    } catch (err) {
      if (!task.signal.aborted) setError(readableError(err))
    } finally {
      if (!task.signal.aborted) { pending.current = null; setBusy(false) }
    }
  }

  return <section className="forum-page">
    {!post && <Link to="/foro" className="forum-back" aria-label="Volver al foro">← Volver al foro</Link>}
    <h1 className="forum-create-title">{post ? 'Editar publicación' : 'Crear publicación'}</h1>
    <form className="forum-create-form" onSubmit={event => { event.preventDefault(); void publish() }}>
      {courses.isPending && <p role="status">Cargando materias…</p>}
      {courses.isError && <div role="alert"><p>{readableError(courses.error)}</p>
        <button type="button" onClick={() => void courses.refetch()}>Reintentar</button></div>}
      {courses.data?.length === 0 && <p role="status">Tu malla no tiene materias activas para publicar.</p>}
      <label htmlFor="post-course">Materia *</label>
      <select id="post-course" required disabled={busy || !courses.data?.length} value={course}
        onChange={event => setCourse(event.target.value)}>
        {post && !courses.data?.some(item => item.id === post.materia.id) && <option value={post.materia.id}>{post.materia.nombre} (materia actual)</option>}
        <option value="">Seleccionar materia</option>
        {courses.data?.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
      </select>
      <label htmlFor="post-title">Título *</label>
      <input id="post-title" required={post?.titulo !== null} minLength={10} maxLength={250} value={title} disabled={busy}
             placeholder="Escribe un título" onChange={event => setTitle(event.target.value)}/>
      <label htmlFor="post-content">Contenido *</label>
      <textarea id="post-content" required minLength={10} maxLength={40000} rows={8} value={content} disabled={busy}
        placeholder="Comparte tu duda, información o aporte" onChange={event => setContent(event.target.value)}/>
      {error && <p role="alert">{error}</p>}
      <div className="forum-create-actions">
        <button type="button" disabled={busy} onClick={() => onCancel ? onCancel() : navigate('/foro')}>Cancelar</button>
        <button type="submit" disabled={busy || !valid}>{busy ? 'Guardando…' : post ? 'Guardar' : 'Publicar'}</button>
      </div>
    </form>
  </section>
}
