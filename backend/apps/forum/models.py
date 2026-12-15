from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models.functions import Length, Now, Trim
from django.db.models.lookups import GreaterThan


class AuditStatus(models.TextChoices):
    CREATED = 'creado', 'Creado'
    MODIFIED = 'modificado', 'Modificado'
    DELETED = 'eliminado', 'Eliminado'


class ForumPost(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_publicacion')
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        db_column='id_usuario',
        related_name='forum_posts',
    )
    origin_student_code = models.ForeignKey(
        'accounts.StudentCode',
        null=True,
        blank=True,
        on_delete=models.RESTRICT,
        db_column='id_codigo_origen',
        related_name='origin_forum_posts',
    )
    course = models.ForeignKey(
        'catalog.Course',
        on_delete=models.RESTRICT,
        db_column='id_materia',
        related_name='forum_posts',
    )
    published_at = models.DateTimeField(
        auto_now_add=True,
        db_default=Now(),
        db_column='fecha_publicacion',
    )

    class Meta:
        db_table = 'publicacion_foro'
        ordering = ('-published_at',)

    def __str__(self):
        return f'Post {self.id} - {self.course}'


class PostVersion(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_version_publicacion')
    post = models.ForeignKey(
        ForumPost,
        on_delete=models.RESTRICT,
        db_column='id_publicacion',
        related_name='versions',
    )
    version_number = models.IntegerField(
        default=1,
        db_default=1,
        db_column='nro_version',
    )
    title = models.CharField(max_length=250, blank=True, null=True, db_column='titulo')
    content = models.TextField(db_column='contenido')
    action_at = models.DateTimeField(
        auto_now_add=True,
        db_default=Now(),
        db_column='fecha_accion',
    )
    audit_status = models.CharField(
        max_length=30,
        choices=AuditStatus.choices,
        default=AuditStatus.CREATED,
        db_default=AuditStatus.CREATED,
        db_column='estado_auditoria',
    )
    action_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        db_column='id_usuario_accion',
        related_name='post_versions_created',
    )

    class Meta:
        db_table = 'version_publicacion'
        ordering = ('post', '-version_number')
        constraints = (
            models.UniqueConstraint(
                fields=('post', 'version_number'),
                name='version_publicacion_numero_unico',
            ),
            models.CheckConstraint(
                condition=models.Q(version_number__gt=0),
                name='version_publicacion_numero_positivo',
            ),
            models.CheckConstraint(
                condition=GreaterThan(Length(Trim('content')), 0),
                name='version_publicacion_contenido_no_vacio',
            ),
            models.CheckConstraint(
                condition=models.Q(audit_status__in=AuditStatus.values),
                name='version_publicacion_estado_valido',
            ),
        )

    def __str__(self):
        return f'Post {self.post_id} - Version {self.version_number}'


class ForumComment(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_comentario')
    post = models.ForeignKey(
        ForumPost,
        on_delete=models.RESTRICT,
        db_column='id_publicacion',
        related_name='comments',
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        db_column='id_usuario',
        related_name='forum_comments',
    )
    parent = models.ForeignKey(
        'self',
        on_delete=models.RESTRICT,
        blank=True,
        null=True,
        db_column='id_coment_padre',
        related_name='replies',
    )
    published_at = models.DateTimeField(
        auto_now_add=True,
        db_default=Now(),
        db_column='fecha_publicacion',
    )

    class Meta:
        db_table = 'comentario_foro'
        ordering = ('published_at',)
        constraints = (
            models.UniqueConstraint(
                fields=('id', 'post'),
                name='comentario_publicacion_unicos',
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(parent__isnull=True)
                    | ~models.Q(parent=models.F('id'))
                ),
                name='comentario_padre_distinto',
            ),
        )

    def clean(self):
        super().clean()
        if self.parent_id and self.post_id and self.parent.post_id != self.post_id:
            raise ValidationError(
                {'parent': 'The parent comment must belong to the same post.'}
            )

    def __str__(self):
        return f'Comment {self.id} on post {self.post_id}'


class CommentVersion(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_version_coment')
    comment = models.ForeignKey(
        ForumComment,
        on_delete=models.RESTRICT,
        db_column='id_comentario',
        related_name='versions',
    )
    version_number = models.IntegerField(
        default=1,
        db_default=1,
        db_column='nro_version',
    )
    content = models.TextField(db_column='contenido')
    audit_status = models.CharField(
        max_length=30,
        choices=AuditStatus.choices,
        default=AuditStatus.CREATED,
        db_default=AuditStatus.CREATED,
        db_column='estado_auditoria',
    )
    action_at = models.DateTimeField(
        auto_now_add=True,
        db_default=Now(),
        db_column='fecha_accion',
    )
    action_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.RESTRICT,
        db_column='id_usuario_accion',
        related_name='comment_versions_created',
    )

    class Meta:
        db_table = 'version_comentario'
        ordering = ('comment', '-version_number')
        constraints = (
            models.UniqueConstraint(
                fields=('comment', 'version_number'),
                name='version_comentario_numero_unico',
            ),
            models.CheckConstraint(
                condition=models.Q(version_number__gt=0),
                name='version_comentario_numero_positivo',
            ),
            models.CheckConstraint(
                condition=GreaterThan(Length(Trim('content')), 0),
                name='version_comentario_contenido_no_vacio',
            ),
            models.CheckConstraint(
                condition=models.Q(audit_status__in=AuditStatus.values),
                name='version_comentario_estado_valido',
            ),
        )

    def __str__(self):
        return f'Comment {self.comment_id} - Version {self.version_number}'
