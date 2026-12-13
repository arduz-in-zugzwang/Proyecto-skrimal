import '../styles/forum.css'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { readableError } from '../../../api/client'
import { useAcademicContext } from '../../../stores/academicContextStore'
import { getAreaColor } from '../../curriculum/utils/areaColors'
import { CourseTag } from '../components/CourseTag'
import { createForumComment, getForumPost, publishedOn } from '../services/forumApi'
import { useAccess } from '../../../stores/authStore'

export function ForumPostPage() {
  const { id = '' } = useParams()
  const context = useAcademicContext()
  const userId = useAccess()?.usuario.id
  return <ForumPostContent key={`${userId}:${context?.codigo}:${id}`} id={id} />
}

function ForumPostContent({ id }: { id: string }) {
  const context = useAcademicContext()
  const userId = useAccess()?.usuario.id
  const client = useQueryClient()
  const [mine, setMine] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const length = text.trim().length
  async function comment() {
    if (!length || length > 5000 || pending.current) return
    const task = new AbortController()
    pending.current = task
    setBusy(true); setError(''); setSuccess(false)
    try {
      await createForumComment(id, text.trim(), task.signal)
      if (task.signal.aborted) return
      setText(''); setSuccess(true)
      await client.invalidateQueries({ queryKey: ['forum-post', userId, context?.codigo, id] })
    } catch (err) {
      if (!task.signal.aborted) setError(readableError(err))
    } finally {
      if (!task.signal.aborted) { pending.current = null; setBusy(false) }
    }
  }
  const post = useQuery({
    queryKey: ['forum-post', userId, context?.codigo, id, mine],
    queryFn: ({ signal }) => getForumPost(id, signal, mine),
    enabled: Boolean(context) && /^\d+$/.test(id),
  })

  return <section className="forum-page">
    <Link to="/foro" className="forum-back">← Volver al foro</Link>

    {post.isPending && <p className="forum-status" role="status">Cargando publicación…</p>}
    {post.isError && <div className="forum-status" role="alert">
      <p>{readableError(post.error)}</p>
      <button type="button" onClick={() => void post.refetch()}>Reintentar</button>
    </div>}

    {post.data && <>
      <article className="forum-card forum-detail"
               style={{ '--forum-area-color': getAreaColor(post.data.materia.area) } as React.CSSProperties}>
        <header className="forum-card-header">
          <span className="forum-author">{post.data.autor}</span>
          <CourseTag course={post.data.materia} />
        </header>
        <h2>{post.data.titulo || 'Publicación sin título'}</h2>
        <time dateTime={post.data.fecha}>{publishedOn(post.data.fecha)}</time>
        <p className="forum-content">{post.data.contenido}</p>
      </article>

      <section className="forum-comments" aria-labelledby="forum-comments-title">
        <h3 id="forum-comments-title">Comentarios ({post.data.comentarios.length})</h3>
        <form className="forum-comment-form" onSubmit={event => { event.preventDefault(); void comment() }}>
          <label htmlFor="comment-content">Únete a la conversación</label>
          <textarea id="comment-content" required minLength={1} maxLength={5000} rows={3}
            aria-describedby="comment-count" placeholder="Escribe tu comentario…" value={text} disabled={busy}
            onChange={event => { setText(event.target.value); setSuccess(false) }} />
          <div className="forum-comment-form-footer"><small id="comment-count">{length} / 5.000 caracteres</small>
            <button type="submit" disabled={busy || !length || length > 5000}>{busy ? 'Publicando…' : 'Comentar'}</button></div>
          {error && <p role="alert">{error}</p>}
          {success && <p role="status">Comentario publicado correctamente.</p>}
        </form>
        <div className="forum-comment-filters" role="group" aria-label="Filtrar comentarios">
          <button type="button" aria-pressed={!mine} onClick={() => setMine(false)}>Todos</button>
          <button type="button" aria-pressed={mine} onClick={() => setMine(true)}>Mis comentarios</button>
        </div>
        {post.data.comentarios.length === 0 && <p className="forum-status">{mine ? 'Todavía no has comentado esta publicación.' : 'Todavía no hay comentarios.'}</p>}
        {post.data.comentarios.map(comment => <article key={comment.id} className="forum-comment">
          <header>
            <span className="forum-author">{comment.autor}</span>
            {comment.responde_a && <span className="forum-reply-to">Respuesta a {comment.responde_a}</span>}
          </header>
          <p className="forum-content">{comment.contenido}</p>
          <time dateTime={comment.fecha}>{publishedOn(comment.fecha)}</time>
        </article>)}
      </section>
    </>}
  </section>
}
