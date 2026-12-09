import '../styles/forum.css'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { readableError } from '../../../api/client'
import { useAcademicContext } from '../../../stores/academicContextStore'
import { ForumPostCard } from '../components/ForumPostCard'
import { getForumPosts } from '../services/forumApi'

export function ForumPage() {
  const context = useAcademicContext()
  const [text, setText] = useState('')
  const [course, setCourse] = useState('')

  // Espera a que el estudiante deje de escribir para no consultar en cada tecla.
  useEffect(() => {
    const timer = setTimeout(() => setCourse(text.trim()), 300)
    return () => clearTimeout(timer)
  }, [text])

  const posts = useQuery({
    queryKey: ['forum-posts', context?.codigo, course],
    queryFn: ({ signal }) => getForumPosts(course, signal),
    enabled: Boolean(context),
  })

  return <section className="forum-page">
    <div className="forum-toolbar">
      <label className="forum-search">
        <span className="forum-search-icon" aria-hidden="true">⌕</span>
        <input type="search" placeholder="Buscar por materia" aria-label="Buscar por materia"
               value={text} onChange={event => setText(event.target.value)} />
      </label>
    </div>

    {posts.isPending && <p className="forum-status" role="status">Cargando publicaciones…</p>}
    {posts.isError && <div className="forum-status" role="alert">
      <p>{readableError(posts.error)}</p>
      <button type="button" onClick={() => void posts.refetch()}>Reintentar</button>
    </div>}
    {posts.data?.length === 0 && <p className="forum-status">
      {course ? `No hay publicaciones de materias que coincidan con «${course}».` : 'Todavía no hay publicaciones en el foro.'}
    </p>}

    <div className="forum-list">
      {posts.data?.map(post => <ForumPostCard key={post.id} post={post} />)}
    </div>
  </section>
}
