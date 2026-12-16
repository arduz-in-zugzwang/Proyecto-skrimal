import '../styles/forum.css'
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { readableError } from '../../../api/client'
import { useAcademicContext } from '../../../stores/academicContextStore'
import { useAccess } from '../../../stores/authStore'
import { getAreaColor } from '../../curriculum/utils/areaColors'
import { ForumPostCard } from '../components/ForumPostCard'
import { CreatePostPage } from './CreatePostPage'
import { deleteForumPost, getMyForumPosts } from '../services/forumApi'
import type { ForumPost } from '../../../types/forum'

function PostActions({ post, onEdit, onDelete }: { post: ForumPost; onEdit: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!open) return
    function close(event: MouseEvent) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return <div className="my-post-actions" ref={menu}>
    <button type="button" className="my-post-actions-toggle" aria-label={`Acciones de ${post.titulo || 'sin título'}`}
      aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(value => !value)}>⋯</button>
    {open && <div role="menu">
      <button role="menuitem" type="button" onClick={() => { setOpen(false); onEdit() }}>Editar</button>
      <button role="menuitem" type="button" onClick={() => { setOpen(false); onDelete() }}>Eliminar</button>
    </div>}
  </div>
}

export function MyPostsPage() {
  const context = useAcademicContext()
  const userId = useAccess()?.usuario.id
  const client = useQueryClient()
  const [editing, setEditing] = useState<ForumPost | null>(null)
  const [deleting, setDeleting] = useState<ForumPost | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const posts = useQuery({
    queryKey: ['forum-posts-mine', userId, context?.codigo],
    queryFn: ({ signal }) => getMyForumPosts(signal),
    enabled: Boolean(userId && context),
  })

  async function removePost() {
    if (!deleting || pending.current) return
    const task = new AbortController()
    pending.current = task
    setBusy(true)
    setError('')
    try {
      await deleteForumPost(deleting.id, task.signal)
      if (task.signal.aborted) return
      client.removeQueries({ queryKey: ['forum-post', userId, context?.codigo, String(deleting.id)] })
      await Promise.all([
        client.invalidateQueries({ queryKey: ['forum-posts-mine', userId] }),
        client.invalidateQueries({ queryKey: ['forum-posts'] }),
      ])
      setDeleting(null)
    } catch (cause) {
      if (!task.signal.aborted) setError(readableError(cause))
    } finally {
      if (!task.signal.aborted) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  if (editing) return <section className="forum-page">
    <CreatePostPage post={editing} onCancel={() => setEditing(null)} onSaved={async () => setEditing(null)} />
  </section>

  return <section className="forum-page my-posts-page">
    <h1 className="forum-create-title">Mis publicaciones</h1>
    {posts.isPending && <p className="forum-status" role="status">Cargando publicaciones…</p>}
    {posts.isError && <div className="forum-status" role="alert">
      <p>{readableError(posts.error)}</p>
      <button type="button" onClick={() => void posts.refetch()}>Reintentar</button>
    </div>}
    {posts.data?.length === 0 && <p className="forum-status">Todavía no tienes publicaciones.</p>}
    <div className="forum-list">
      {posts.data?.map(post => <article className="forum-card my-post-card" key={post.id}
        style={{ '--forum-area-color': getAreaColor(post.materia.area) } as React.CSSProperties}>
        <Link className="my-post-card-link" to={`/foro/${post.id}`} aria-label={`Abrir publicación ${post.titulo || 'sin título'}`}>
          <ForumPostCard post={post} detailLink={false} />
        </Link>
        <PostActions post={post} onEdit={() => setEditing(post)} onDelete={() => { setError(''); setDeleting(post) }} />
      </article>)}
    </div>
    {deleting && <div className="my-post-dialog-backdrop" onKeyDown={event => {
      if (event.key === 'Escape' && !busy) { setDeleting(null); setError('') }
    }}>
      <section className="my-post-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-post-title">
        <h2 id="delete-post-title">¿Eliminar esta publicación?</h2>
        <p>La publicación dejará de aparecer en el foro.</p>
        {error && <p role="alert">{error}</p>}
        <div className="forum-create-actions">
          <button type="button" autoFocus disabled={busy} onClick={() => { setDeleting(null); setError('') }}>Cancelar</button>
          <button type="button" disabled={busy} onClick={() => void removePost()}>{busy ? 'Eliminando…' : 'Eliminar'}</button>
        </div>
      </section>
    </div>}
  </section>
}
