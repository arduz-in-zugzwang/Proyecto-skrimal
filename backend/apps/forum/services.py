"""PB-13: consultar las publicaciones del foro y filtrarlas por materia."""
import unicodedata

from django.db.models import OuterRef, Subquery
from django.db import transaction
from rest_framework.exceptions import PermissionDenied, ValidationError
from apps.catalog.models import Course

from .models import AuditStatus, CommentVersion, ForumComment, ForumPost, PostVersion
from .serializers import EditPostSerializer
from django.http import Http404


def _lock_visible_post(posts, unavailable='La publicación no está disponible.'):
    post = posts.select_for_update().first()
    if post is None:
        raise Http404(unavailable)
    # Una consulta posterior al bloqueo ve la versión confirmada por el escritor anterior.
    latest = post.versions.order_by('-version_number').first()
    if latest is None or latest.audit_status == AuditStatus.DELETED:
        raise Http404(unavailable)
    return post, latest


@transaction.atomic
def create_comment(author, post_id, contenido, parent=None):
    post, _ = _lock_visible_post(ForumPost.objects.filter(pk=post_id), 'La publicación no existe o fue eliminada.')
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


def _ensure_code_owner(author, student_code):
    if student_code.user_id != author.pk:
        raise PermissionDenied('El código académico no pertenece a la cuenta.')


def _available_course(student_code, materia):
    course = available_courses(student_code).filter(pk=materia).first()
    if course is None:
        raise ValidationError({'materia': 'Selecciona una materia activa de tu malla.'})
    return course


@transaction.atomic
def create_post(author, student_code, materia, titulo, contenido):
    _ensure_code_owner(author, student_code)
    course = _available_course(student_code, materia)
    post = ForumPost.objects.create(author=author, origin_student_code=student_code, course=course)
    PostVersion.objects.create(post=post, version_number=1, title=titulo, content=contenido,
                               action_user=author, audit_status=AuditStatus.CREATED)
    return visible_post(post.pk)


@transaction.atomic
def edit_post(author, student_code, post_id, data):
    _ensure_code_owner(author, student_code)
    post, latest = _lock_visible_post(ForumPost.objects.filter(
        pk=post_id, author=author, origin_student_code=student_code,
    ))

    form = EditPostSerializer(data=data, partial=True)
    form.is_valid(raise_exception=True)
    changes = form.validated_data
    title = changes.get('titulo', latest.title)
    content = changes.get('contenido', latest.content)
    course_id = changes.get('materia', post.course_id)
    if course_id != post.course_id:
        post.course = _available_course(student_code, course_id)
        post.save(update_fields=['course'])
    elif title == latest.title and content == latest.content:
        return visible_post(post.pk)

    PostVersion.objects.create(post=post, version_number=latest.version_number + 1,
                               title=title, content=content, audit_status=AuditStatus.MODIFIED,
                               action_user=author)
    return visible_post(post.pk)


@transaction.atomic
def delete_post(author, student_code, post_id):
    _ensure_code_owner(author, student_code)
    post, latest = _lock_visible_post(ForumPost.objects.filter(
        pk=post_id, author=author, origin_student_code=student_code,
    ))
    PostVersion.objects.create(post=post, version_number=latest.version_number + 1,
                               title=latest.title, content=latest.content,
                               audit_status=AuditStatus.DELETED, action_user=author)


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


def visible_posts_queryset():
    return _with_last_version(
        ForumPost.objects.select_related('author', 'course__academic_area'),
        PostVersion.objects.filter(post=OuterRef('pk')),
        ('title', 'content'),
    ).order_by('-published_at', '-pk')


def visible_posts(course_name='', course_ids=None, limit=None):
    """Publicaciones recientes con filtros opcionales compatibles con PB-13."""
    posts = visible_posts_queryset()
    if course_ids is not None:
        posts = posts.filter(course_id__in=course_ids)
    search = normalize(course_name)
    result = [post for post in posts if search in normalize(post.course.name)] if search else list(posts)
    return result[:limit] if limit is not None else result




def visible_post(pk):
    return visible_posts_queryset().filter(pk=pk).first()


def visible_comments(post):
    """Comentarios de la publicación, del más nuevo al más antiguo."""
    return _with_last_version(
        ForumComment.objects.filter(post=post).select_related('author', 'parent__author'),
        CommentVersion.objects.filter(comment=OuterRef('pk')),
        ('content',),
    ).order_by('-published_at', '-pk')
