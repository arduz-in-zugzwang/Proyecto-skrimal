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
import { commentThreads } from '../services/commentThreads'
import { CommentReplyForm } from '../components/CommentReplyForm'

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
  const [expanded, setExpanded] = useState(false)
  const [replyId, setReplyId] = useState<number | null>(null)
  const [replySuccess, setReplySuccess] = useState(false)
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
      setText(''); setExpanded(false); setSuccess(true)
      await client.invalidateQueries({ queryKey: ['forum-post', userId, context?.codigo, id] })
    } catch (err) {
      if (!task.signal.aborted) setError(readableError(err))
    } finally {
      if (!task.signal.aborted) { pending.current = null; setBusy(false) }
    }
  }
  const post = useQuery({
    queryKey: ['forum-post', userId, context?.codigo, id],
    queryFn: ({ signal }) => getForumPost(id, signal),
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
        <form className={`forum-comment-form${expanded ? ' is-expanded' : ''}`} onSubmit={event => { event.preventDefault(); void comment() }}>
          <div className="forum-comment-editor-row">
          <textarea id="comment-content" required minLength={1} maxLength={5000} rows={expanded ? 3 : 1}
            aria-label="Añade un comentario" aria-describedby={expanded ? 'comment-count' : undefined}
            onFocus={() => setExpanded(true)} placeholder="Añade un comentario…" value={text} disabled={busy}
            onChange={event => { setText(event.target.value); setSuccess(false) }} />
          </div>
          {expanded && <div className="forum-comment-form-footer"><small id="comment-count">{length} / 5.000 caracteres</small>
            <div className="forum-comment-actions">
            <button type="button" disabled={busy} onClick={() => { setText(''); setExpanded(false); setError(''); setSuccess(false) }}>Cancelar</button>
            <button type="submit" disabled={busy || !length || length > 5000}>{busy ? 'Publicando…' : 'Comentar'}</button></div></div>}
          {error && <p role="alert">{error}</p>}
          {success && <p role="status">Comentario publicado correctamente.</p>}
        </form>
        {post.data.comentarios.length === 0 && <p className="forum-status">Todavía no hay comentarios.</p>}
        {replySuccess && <p role="status">Respuesta publicada correctamente.</p>}
        {commentThreads(post.data.comentarios).map(({ comment, depth }) => <article key={comment.id}
          className={`forum-comment${depth ? ' forum-comment-reply' : ''}`}
          style={{ marginLeft: `${Math.min(depth, 3) * 1}rem` }}>
          <div className="forum-comment-body">
          <header>
            <span className="forum-author">{comment.autor}</span>
            <time dateTime={comment.fecha}>{publishedOn(comment.fecha)}</time>
          </header>
          {comment.responde_a && <p className="forum-reply-to">En respuesta a {comment.responde_a}</p>}
          <p className="forum-content">{comment.contenido}</p>
          <button type="button" className="forum-reply-button" onClick={() => { setReplyId(comment.id); setReplySuccess(false) }}>Responder</button>
          {replyId === comment.id && <CommentReplyForm key={comment.id} postId={id} parent={comment}
            onCancel={() => setReplyId(null)} onSaved={async () => {
              await client.invalidateQueries({ queryKey: ['forum-post', userId, context?.codigo, id] })
              setReplyId(null); setReplySuccess(true)
            }} />}
          </div>
        </article>)}
      </section>
    </>}
  </section>
}
