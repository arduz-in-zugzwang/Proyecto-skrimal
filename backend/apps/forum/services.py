"""PB-13: consultar las publicaciones del foro y filtrarlas por materia."""
import unicodedata

from django.db.models import OuterRef, Subquery
from django.db import transaction
from rest_framework.exceptions import ValidationError
from apps.catalog.models import Course

from .models import AuditStatus, CommentVersion, ForumComment, ForumPost, PostVersion
from django.http import Http404


@transaction.atomic
def create_comment(author, post_id, contenido, parent=None):
    post = visible_post(post_id)
    if post is None:
        raise Http404('La publicación no existe o fue eliminada.')
    parent_comment = None
    if parent is not None:
        parent_comment = visible_comments(post).filter(pk=parent).first()
        if parent_comment is None:
            raise ValidationError({'parent': 'El comentario no está disponible en esta publicación.'})
    comment = ForumComment.objects.create(post=post, author=author, parent=parent_comment)
    CommentVersion.objects.create(comment=comment, version_number=1, content=contenido,
                                  action_user=author, audit_status=AuditStatus.CREATED)
    return visible_comments(post).get(pk=comment.pk)


def available_courses(student_code):
    return Course.objects.filter(
        is_active=True, curriculum_courses__semester__curriculum_id=student_code.curriculum_id,
    ).select_related('academic_area').distinct().order_by('name', 'code', 'pk')


@transaction.atomic
def create_post(author, student_code, materia, titulo, contenido):
    course = available_courses(student_code).filter(pk=materia).first()
    if course is None:
        raise ValidationError({'materia': 'Selecciona una materia activa de tu malla.'})
    post = ForumPost.objects.create(author=author, course=course)
    PostVersion.objects.create(post=post, version_number=1, title=titulo, content=contenido,
                               action_user=author, audit_status=AuditStatus.CREATED)
    return visible_post(post.pk)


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


def visible_posts(course_name='', course_ids=None, limit=None):
    """Publicaciones de todas las materias, de la más reciente a la más antigua.

    ``course_ids`` limita a esas materias y ``limit`` corta el resultado; ambos son
    opcionales para conservar el contrato de PB-13.
    """
    posts = _with_last_version(
        ForumPost.objects.select_related('author', 'course__academic_area'),
        PostVersion.objects.filter(post=OuterRef('pk')),
        ('title', 'content'),
    ).order_by('-published_at', '-pk')
    if course_ids is not None:
        posts = posts.filter(course_id__in=course_ids)
    search = normalize(course_name)
    result = [post for post in posts if search in normalize(post.course.name)] if search else list(posts)
    return result[:limit] if limit is not None else result


def visible_post(pk):
    return next(iter(_with_last_version(
        ForumPost.objects.filter(pk=pk).select_related('author', 'course__academic_area'),
        PostVersion.objects.filter(post=OuterRef('pk')),
        ('title', 'content'),
    )), None)


def visible_comments(post):
    """Comentarios de la publicación, del más nuevo al más antiguo."""
    return _with_last_version(
        ForumComment.objects.filter(post=post).select_related('author', 'parent__author'),
        CommentVersion.objects.filter(comment=OuterRef('pk')),
        ('content',),
    ).order_by('-published_at', '-pk')
