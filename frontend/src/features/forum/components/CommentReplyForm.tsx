import { useEffect, useRef, useState } from 'react'
import type { ForumComment } from '../../../types/forum'
import { createForumComment } from '../services/forumApi'
import { readableError } from '../../../api/client'

export function CommentReplyForm({ postId, parent, onCancel, onSaved }: {
  postId: string; parent: ForumComment; onCancel: () => void; onSaved: () => Promise<void>
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { input.current?.focus(); return () => pending.current?.abort() }, [])
  const length = text.trim().length
  async function submit() {
    if (!length || length > 5000 || pending.current) return
    const task = new AbortController()
    pending.current = task
    setBusy(true); setError('')
    try {
      await createForumComment(postId, text.trim(), task.signal, parent.id)
      if (!task.signal.aborted) await onSaved()
    } catch (err) {
      if (!task.signal.aborted) setError(readableError(err))
    } finally {
      if (!task.signal.aborted) { pending.current = null; setBusy(false) }
    }
  }
  return <form className="forum-comment-form is-expanded" onSubmit={event => { event.preventDefault(); void submit() }}>
    <label htmlFor={`reply-${parent.id}`}>Responder a {parent.autor}</label>
    <textarea ref={input} id={`reply-${parent.id}`} value={text} rows={3} required minLength={1} maxLength={5000}
      disabled={busy} onChange={event => setText(event.target.value)} placeholder="Escribe tu respuesta…" />
    <div className="forum-comment-form-footer"><small>{length} / 5.000 caracteres</small>
      <div className="forum-comment-actions">
        <button type="button" disabled={busy} onClick={onCancel}>Cancelar</button>
        <button type="submit" disabled={busy || !length || length > 5000}>{busy ? 'Publicando…' : 'Responder'}</button>
      </div></div>
    {error && <p role="alert">{error}</p>}
  </form>
}
