from django.db import models
from django.db.models.functions import Now


class AcademicEvent(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_evento')
    enrollment = models.ForeignKey(
        'academics.CourseEnrollment',
        on_delete=models.RESTRICT,
        db_column='id_inscripcion',
        related_name='academic_events',
    )
    partial_number = models.IntegerField(db_column='numero_parcial')
    event_at = models.DateTimeField(db_column='fecha_evento')
    created_at = models.DateTimeField(
        auto_now_add=True,
        db_default=Now(),
        db_column='fecha_creacion',
    )

    class Meta:
        db_table = 'evento_academico'
        ordering = ('event_at',)
        constraints = (
            models.UniqueConstraint(
                fields=('enrollment', 'partial_number'),
                name='evento_inscripcion_parcial_unicos',
            ),
            models.CheckConstraint(
                condition=models.Q(partial_number__range=(1, 3)),
                name='evento_numero_parcial_valido',
            ),
        )

    def __str__(self):
        return f'{self.enrollment} - Partial {self.partial_number}'
