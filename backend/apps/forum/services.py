"""PB-13: consultar las publicaciones del foro y filtrarlas por materia."""
import unicodedata

from django.db.models import OuterRef, Subquery

from .models import AuditStatus, CommentVersion, ForumComment, ForumPost, PostVersion


def normalize(text):
    """'Algorítmica II' -> 'algoritmica ii' (sin tildes ni mayúsculas)."""
    text = unicodedata.normalize('NFD', text or '')
    return ''.join(char for char in text if unicodedata.category(char) != 'Mn').casefold().strip()


def _with_last_version(queryset, versions, fields):
    """Agrega a cada fila los datos de su última versión (el contenido vive en las versiones)."""
    last = versions.order_by('-version_number')
    queryset = queryset.annotate(**{
        f'last_{field}': Subquery(last.values(field)[:1]) for field in (*fields, 'audit_status')
    })
    # Sin versiones o con la última eliminada: no se muestra.
    return queryset.filter(last_content__isnull=False).exclude(last_audit_status=AuditStatus.DELETED)


def visible_posts(course_name=''):
    """Publicaciones de todas las materias, de la más reciente a la más antigua."""
    posts = _with_last_version(
        ForumPost.objects.select_related('author', 'course__academic_area'),
        PostVersion.objects.filter(post=OuterRef('pk')),
        ('title', 'content'),
    ).order_by('-published_at', '-pk')
    search = normalize(course_name)
    if not search:
        return list(posts)
    return [post for post in posts if search in normalize(post.course.name)]


def visible_post(pk):
    return next(iter(_with_last_version(
        ForumPost.objects.filter(pk=pk).select_related('author', 'course__academic_area'),
        PostVersion.objects.filter(post=OuterRef('pk')),
        ('title', 'content'),
    )), None)


def visible_comments(post):
    """Comentarios de la publicación en orden cronológico."""
    return _with_last_version(
        ForumComment.objects.filter(post=post).select_related('author', 'parent__author'),
        CommentVersion.objects.filter(comment=OuterRef('pk')),
        ('content',),
    ).order_by('published_at', 'pk')
