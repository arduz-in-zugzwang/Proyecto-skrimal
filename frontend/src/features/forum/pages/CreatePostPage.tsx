import '../styles/forum.css'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAcademicContext } from '../../../stores/academicContextStore'
import { useAccess } from '../../../stores/authStore'
import { readableError } from '../../../api/client'
import { createForumPost, getForumCourses } from '../services/forumApi'

export function CreatePostPage() {
  const context = useAcademicContext()
  const userId = useAccess()?.usuario.id
  return <CreatePostForm key={`${userId}:${context?.codigo}`} />
}

function CreatePostForm() {
  const context = useAcademicContext()
  const userId = useAccess()?.usuario.id
  const navigate = useNavigate()
  const client = useQueryClient()
  const [course, setCourse] = useState('')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const courses = useQuery({
    queryKey: ['forum-courses', userId, context?.codigo],
    queryFn: ({ signal }) => getForumCourses(signal), enabled: !!context,
  })
const valid = !!course && title.trim().length >= 10 && title.trim().length <= 250 && content.trim().length >= 10 && content.trim().length <= 40000
  async function publish() {
    if (!valid || pending.current) return
    const task = new AbortController()
    pending.current = task
    setBusy(true); setError('')
    try {
      await createForumPost({ materia: Number(course), titulo: title.trim(), contenido: content.trim() }, task.signal)
      if (task.signal.aborted) return
      await client.invalidateQueries({ queryKey: ['forum-posts'] })
      if (!task.signal.aborted) navigate('/foro', { replace: true, state: { published: true } })
    } catch (err) {
      if (!task.signal.aborted) setError(readableError(err))
    } finally {
      if (!task.signal.aborted) { pending.current = null; setBusy(false) }
    }
  }

  return <section className="forum-page">
    <Link to="/foro" className="forum-back" aria-label="Volver al foro">← Volver al foro</Link>
    <h1 className="forum-create-title">Crear publicación</h1>
    <form className="forum-create-form" onSubmit={event => { event.preventDefault(); void publish() }}>
      {courses.isPending && <p role="status">Cargando materias…</p>}
      {courses.isError && <div role="alert"><p>{readableError(courses.error)}</p>
        <button type="button" onClick={() => void courses.refetch()}>Reintentar</button></div>}
      {courses.data?.length === 0 && <p role="status">Tu malla no tiene materias activas para publicar.</p>}
      <label htmlFor="post-course">Materia *</label>
      <select id="post-course" required disabled={busy || !courses.data?.length} value={course}
        onChange={event => setCourse(event.target.value)}>
        <option value="">Seleccionar materia</option>
        {courses.data?.map(item => <option key={item.id} value={item.id}>{item.nombre}</option>)}
      </select>
      <label htmlFor="post-title">Título *</label>
      <input id="post-title" required minLength={10} maxLength={250} value={title} disabled={busy}
             placeholder="Escribe un título" onChange={event => setTitle(event.target.value)}/>
      <label htmlFor="post-content">Contenido *</label>
      <textarea id="post-content" required minLength={10} maxLength={40000} rows={8} value={content} disabled={busy}
        placeholder="Comparte tu duda, información o aporte" onChange={event => setContent(event.target.value)}/>
      {error && <p role="alert">{error}</p>}
      <div className="forum-create-actions">
        <button type="button" disabled={busy} onClick={() => navigate('/foro')}>Cancelar</button>
        <button type="submit" disabled={busy || !valid}>{busy ? 'Publicando…' : 'Publicar'}</button>
      </div>
    </form>
  </section>
}
