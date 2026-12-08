from django.db import models
from django.db.models.functions import Now
from django.utils import timezone


class AcademicArea(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_area')
    name = models.CharField(
        max_length=250,
        unique=True,
        db_column='nombre_area',
    )
    is_active = models.BooleanField(
        default=True,
        db_default=True,
        db_column='estado',
    )

    class Meta:
        db_table = 'area_academica'
        ordering = ('name',)

    def __str__(self):
        return self.name


class Career(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_carrera')
    name = models.CharField(
        max_length=250,
        unique=True,
        db_column='nombre_carrera',
    )
    is_active = models.BooleanField(
        default=True,
        db_default=True,
        db_column='estado',
    )

    class Meta:
        db_table = 'carreras'
        ordering = ('name',)

    def __str__(self):
        return self.name


class Curriculum(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_malla')
    career = models.ForeignKey(
        Career,
        on_delete=models.RESTRICT,
        db_column='id_carrera',
        related_name='curriculums',
    )
    name = models.CharField(max_length=250, db_column='nombre_malla')
    pdf = models.CharField(max_length=500, blank=True, null=True, db_column='pdf')
    version = models.IntegerField(
        default=1,
        db_default=1,
        db_column='version',
    )
    created_at = models.DateTimeField(
        default=timezone.now,
        db_default=Now(),
        db_column='fecha',
    )

    class Meta:
        db_table = 'malla_curricular'
        ordering = ('career__name', '-version')
        constraints = (
            models.UniqueConstraint(
                fields=('career', 'version'),
                name='malla_carrera_version_unica',
            ),
            models.CheckConstraint(
                condition=models.Q(version__gt=0),
                name='malla_version_positiva',
            ),
        )

    def __str__(self):
        return f'{self.career.name} - {self.name} (v{self.version})'


class CurriculumSemester(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_semestre')
    curriculum = models.ForeignKey(
        Curriculum,
        on_delete=models.RESTRICT,
        db_column='id_malla',
        related_name='semesters',
    )
    number = models.IntegerField(db_column='nro_semestre')

    class Meta:
        db_table = 'semestre_curricular'
        ordering = ('curriculum', 'number')
        constraints = (
            models.UniqueConstraint(
                fields=('curriculum', 'number'),
                name='semestre_malla_numero_unico',
            ),
            models.CheckConstraint(
                condition=models.Q(number__gt=0),
                name='semestre_numero_positivo',
            ),
        )

    def __str__(self):
        return f'{self.curriculum} - Semester {self.number}'


class Course(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_materia')
    academic_area = models.ForeignKey(
        AcademicArea,
        on_delete=models.RESTRICT,
        db_column='id_area',
        related_name='courses',
    )
    code = models.CharField(
        max_length=30,
        unique=True,
        db_column='codigo_materia',
    )
    name = models.CharField(max_length=250, db_column='nombre_materia')
    description = models.TextField(blank=True, null=True, db_column='descripcion')
    credits = models.IntegerField(db_column='creditos')
    is_active = models.BooleanField(
        default=True,
        db_default=True,
        db_column='estado',
    )

    class Meta:
        db_table = 'materias'
        ordering = ('code',)
        constraints = (
            models.CheckConstraint(
                condition=models.Q(credits__gte=0),
                name='materia_creditos_no_negativos',
            ),
        )

    def __str__(self):
        return f'{self.code} - {self.name}'


class CurriculumCourse(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_materia_malla')
    course = models.ForeignKey(
        Course,
        on_delete=models.RESTRICT,
        db_column='id_materia',
        related_name='curriculum_courses',
    )
    semester = models.ForeignKey(
        CurriculumSemester,
        on_delete=models.RESTRICT,
        db_column='id_semestre',
        related_name='curriculum_courses',
    )

    class Meta:
        db_table = 'materia_malla'
        ordering = ('semester__number', 'course__code')
        constraints = (
            models.UniqueConstraint(
                fields=('course', 'semester'),
                name='materia_semestre_unicos',
            ),
        )

    def __str__(self):
        return f'{self.course} - {self.semester}'


class Prerequisite(models.Model):
    id = models.AutoField(primary_key=True, db_column='id_prerrequisito')
    curriculum_course = models.ForeignKey(
        CurriculumCourse,
        on_delete=models.RESTRICT,
        db_column='id_materia_malla',
        related_name='prerequisites',
    )
    predecessor = models.ForeignKey(
        CurriculumCourse,
        on_delete=models.RESTRICT,
        db_column='id_materia_predecesora',
        related_name='dependent_courses',
    )

    class Meta:
        db_table = 'prerrequisitos'
        ordering = ('curriculum_course', 'predecessor')
        constraints = (
            models.UniqueConstraint(
                fields=('curriculum_course', 'predecessor'),
                name='prerrequisito_relacion_unica',
            ),
            models.CheckConstraint(
                condition=~models.Q(curriculum_course=models.F('predecessor')),
                name='prerrequisito_materias_distintas',
            ),
        )

    def __str__(self):
        return f'{self.curriculum_course} requires {self.predecessor}'
