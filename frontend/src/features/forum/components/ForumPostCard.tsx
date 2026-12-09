import { Link } from 'react-router-dom'
import { getAreaColor } from '../../curriculum/utils/areaColors'
import type { ForumPost } from '../../../types/forum'
import { publishedOn } from '../services/forumApi'
import { CourseTag } from './CourseTag'

export function ForumPostCard({ post }: { post: ForumPost }) {
  const title = post.titulo || 'Publicación sin título'
  return <article className="forum-card" style={{ '--forum-area-color': getAreaColor(post.materia.area) } as React.CSSProperties}>
    <header className="forum-card-header">
      <span className="forum-author">{post.autor}</span>
      <CourseTag course={post.materia} />
    </header>
    <h3>{title}</h3>
    <p className="forum-excerpt">{post.contenido}</p>
    <footer className="forum-card-footer">
      <time dateTime={post.fecha}>{publishedOn(post.fecha)}</time>
      <Link to={`/foro/${post.id}`} className="forum-open" aria-label={`Abrir la publicación «${title}»`}>→</Link>
    </footer>
  </article>
}
