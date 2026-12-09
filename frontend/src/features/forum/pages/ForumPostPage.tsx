import '../styles/forum.css'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { readableError } from '../../../api/client'
import { useAcademicContext } from '../../../stores/academicContextStore'
import { getAreaColor } from '../../curriculum/utils/areaColors'
import { CourseTag } from '../components/CourseTag'
import { getForumPost, publishedOn } from '../services/forumApi'

export function ForumPostPage() {
  const { id = '' } = useParams()
  const context = useAcademicContext()
  const post = useQuery({
    queryKey: ['forum-post', context?.codigo, id],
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
        {post.data.comentarios.length === 0 && <p className="forum-status">Todavía no hay comentarios.</p>}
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
