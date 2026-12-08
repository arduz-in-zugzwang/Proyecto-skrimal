from django.db import models
from django.db.models.functions import Now


class EnrollmentStatus(models.TextChoices):
    TAKEN = 'cursado', 'Cursado'
    PASSED = 'aprobado', 'Aprobado'
    FAILED = 'reprobado', 'Reprobado'
    WITHDRAWN = 'retirado', 'Retirado'
    TRANSFERRED = 'convalidado', 'Convalidado'
    PROFICIENCY = 'suficiencia', 'Suficiencia'


class AcademicPeriod(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_periodo')
    name = models.CharField(
        max_length=250,
        unique=True,
        db_column='nombre_periodo',
    )
    start_date = models.DateField(db_column='fecha_inicio')
    end_date = models.DateField(db_column='fecha_fin')

    class Meta:
        db_table = 'periodo_academico'
        ordering = ('-start_date',)
        constraints = (
            models.CheckConstraint(
                condition=models.Q(end_date__gte=models.F('start_date')),
                name='periodo_fechas_validas',
            ),
        )

    def __str__(self):
        return self.name


class CourseEnrollment(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_inscripcion')
    student_code = models.ForeignKey(
        'accounts.StudentCode',
        on_delete=models.RESTRICT,
        db_column='id_codigo',
        related_name='course_enrollments',
    )
    curriculum_course = models.ForeignKey(
        'catalog.CurriculumCourse',
        on_delete=models.RESTRICT,
        db_column='id_materia_malla',
        related_name='course_enrollments',
    )
    academic_period = models.ForeignKey(
        AcademicPeriod,
        on_delete=models.RESTRICT,
        db_column='id_periodo',
        related_name='course_enrollments',
    )
    attempt_number = models.IntegerField(
        default=1,
        db_default=1,
        db_column='nro_intento',
    )
    status = models.CharField(
        max_length=30,
        choices=EnrollmentStatus.choices,
        db_column='estado',
    )
    created_at = models.DateTimeField(
        auto_now_add=True,
        db_default=Now(),
        db_column='fecha_creacion',
    )

    class Meta:
        db_table = 'inscripcion_materia'
        ordering = ('-academic_period__start_date', 'curriculum_course')
        constraints = (
            models.UniqueConstraint(
                fields=('student_code', 'curriculum_course', 'academic_period'),
                name='inscripcion_codigo_materia_periodo_unicos',
            ),
            models.UniqueConstraint(
                fields=('student_code', 'curriculum_course', 'attempt_number'),
                name='inscripcion_codigo_materia_intento_unicos',
            ),
            models.CheckConstraint(
                condition=models.Q(attempt_number__gt=0),
                name='inscripcion_intento_positivo',
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=EnrollmentStatus.values),
                name='inscripcion_estado_valido',
            ),
        )

    def __str__(self):
        return (
            f'{self.student_code} - {self.curriculum_course} '
            f'({self.academic_period})'
        )


class Grade(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_calificacion')
    enrollment = models.OneToOneField(
        CourseEnrollment,
        on_delete=models.RESTRICT,
        db_column='id_inscripcion',
        related_name='grade',
    )
    first_partial_grade = models.IntegerField(blank=True, null=True, db_column='n1p')
    second_partial_grade = models.IntegerField(blank=True, null=True, db_column='n2p')
    final_exam_grade = models.IntegerField(blank=True, null=True, db_column='nfp')
    final_grade = models.IntegerField(blank=True, null=True, db_column='n_final')
    first_partial_absences = models.IntegerField(blank=True, null=True, db_column='f1p')
    second_partial_absences = models.IntegerField(blank=True, null=True, db_column='f2p')
    final_exam_absences = models.IntegerField(blank=True, null=True, db_column='fpf')

    class Meta:
        db_table = 'calificaciones'
        constraints = (
            models.CheckConstraint(
                condition=(
                    models.Q(first_partial_grade__isnull=True)
                    | models.Q(first_partial_grade__range=(0, 100))
                ),
                name='calificacion_n1p_rango_valido',
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(second_partial_grade__isnull=True)
                    | models.Q(second_partial_grade__range=(0, 100))
                ),
                name='calificacion_n2p_rango_valido',
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(final_exam_grade__isnull=True)
                    | models.Q(final_exam_grade__range=(0, 100))
                ),
                name='calificacion_nfp_rango_valido',
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(final_grade__isnull=True)
                    | models.Q(final_grade__range=(0, 100))
                ),
                name='calificacion_final_rango_valido',
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(first_partial_absences__isnull=True)
                    | models.Q(first_partial_absences__gte=0)
                ),
                name='calificacion_f1p_no_negativa',
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(second_partial_absences__isnull=True)
                    | models.Q(second_partial_absences__gte=0)
                ),
                name='calificacion_f2p_no_negativa',
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(final_exam_absences__isnull=True)
                    | models.Q(final_exam_absences__gte=0)
                ),
                name='calificacion_fpf_no_negativa',
            ),
        )

    def __str__(self):
        return f'Grades for {self.enrollment}'
