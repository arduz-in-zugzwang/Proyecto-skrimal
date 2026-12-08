from django.conf import settings
from django.contrib.postgres.functions import TransactionNow
from django.db import models
from django.db.models import Q


class NotificationType(models.TextChoices):
    GENERAL = 'general', 'General'
    COURSE = 'anuncio_materia', 'Anuncio de materia'
    EXAM = 'recordatorio_examen', 'Recordatorio de examen'
    ABSENCE = 'alerta_faltas', 'Alerta de faltas'
    POST = 'publicacion', 'Publicación'
    COMMENT = 'comentario', 'Comentario'
    MOTIVATION = 'motivacion', 'Motivación'


class Notification(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_notificacion')
    event = models.ForeignKey('evaluations.AcademicEvent', on_delete=models.RESTRICT, null=True, blank=True, db_column='id_evento')
    enrollment = models.ForeignKey('academics.CourseEnrollment', on_delete=models.RESTRICT, null=True, blank=True, db_column='id_inscripcion')
    post = models.ForeignKey('forum.ForumPost', on_delete=models.RESTRICT, null=True, blank=True, db_column='id_publicacion')
    comment = models.ForeignKey('forum.ForumComment', on_delete=models.RESTRICT, null=True, blank=True, db_column='id_comentario')
    sender = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.RESTRICT, null=True, blank=True, db_column='id_usuario_emisor')
    course = models.ForeignKey('catalog.Course', on_delete=models.RESTRICT, null=True, blank=True, db_column='id_materia')
    title = models.CharField(max_length=150, db_column='titulo')
    message = models.TextField(db_column='mensaje')
    kind = models.CharField(max_length=100, choices=NotificationType.choices, db_column='tipo_notificacion')
    created_at = models.DateTimeField(db_default=TransactionNow(), editable=False, db_column='fecha_creacion')
    scheduled_at = models.DateTimeField(null=True, blank=True, db_column='fecha_programada')
    is_active = models.BooleanField(default=True, db_default=True, db_column='estado')

    class Meta:
        db_table = 'notificaciones'
        constraints = [
            models.CheckConstraint(condition=Q(kind__in=NotificationType.values), name='notificacion_tipo_valido'),
            models.CheckConstraint(
                condition=~Q(kind=NotificationType.EXAM) | Q(event__isnull=False, scheduled_at__isnull=False),
                name='notification_exam_references',
            ),
            models.CheckConstraint(
                condition=~Q(kind=NotificationType.ABSENCE) | Q(enrollment__isnull=False),
                name='notification_absence_references',
            ),
            models.CheckConstraint(
                condition=~Q(kind=NotificationType.COURSE) | Q(course__isnull=False),
                name='notification_course_references',
            ),
            models.CheckConstraint(
                condition=~Q(kind=NotificationType.POST) | Q(post__isnull=False),
                name='notification_post_references',
            ),
            models.CheckConstraint(
                condition=~Q(kind=NotificationType.COMMENT) | Q(comment__isnull=False, post__isnull=False),
                name='notification_comment_references',
            ),
        ]

    def __str__(self):
        return self.title


class NotificationStudentCode(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_notificacion_codigo')
    notification = models.ForeignKey(Notification, on_delete=models.RESTRICT, db_column='id_notificacion', related_name='recipients')
    student_code = models.ForeignKey('accounts.StudentCode', on_delete=models.RESTRICT, db_column='id_codigo')
    is_read = models.BooleanField(default=False, db_default=False, db_column='leido')
    read_at = models.DateTimeField(null=True, blank=True, db_column='fecha_lectura')

    class Meta:
        db_table = 'notificacion_codigo'
        constraints = [
            models.UniqueConstraint(fields=('notification', 'student_code'), name='notificacion_destinatario_unico'),
            models.CheckConstraint(
                condition=Q(is_read=False, read_at__isnull=True) | Q(is_read=True, read_at__isnull=False),
                name='notificacion_lectura_coherente',
            ),
        ]


# --- PB-15: anuncios informativos ------------------------------------------------------------

ANNOUNCEMENT_KINDS = (NotificationType.GENERAL, NotificationType.COURSE)


class AnnouncementManager(models.Manager):
    def get_queryset(self):
        return super().get_queryset().filter(kind__in=ANNOUNCEMENT_KINDS)


class Announcement(Notification):
    """Vista de las notificaciones de tipo anuncio (general o de materia). No crea otra tabla."""
    objects = AnnouncementManager()

    class Meta:
        proxy = True
        verbose_name = 'anuncio'
        verbose_name_plural = 'anuncios'
