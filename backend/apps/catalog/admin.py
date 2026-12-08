"""PB-14: el catálogo académico se consulta en Django Admin, pero no se modifica.

Todas las clases usan ReadOnlyAdminMixin: no hay botones de agregar, guardar o
eliminar, y si alguien envía la petición igual (por ejemplo, con un POST manual),
Django responde 403. El catálogo se carga con fixtures o comandos de gestión.
"""
from django.contrib import admin
from django.db.models import Count
from django.utils.html import format_html, format_html_join
from django.utils.safestring import mark_safe

from common.admin import ReadOnlyAdminMixin

from .models import (
    AcademicArea,
    Career,
    Course,
    Curriculum,
    CurriculumCourse,
    CurriculumSemester,
    Prerequisite,
)
from .services import courses_by_semester, describe_curriculum_course


def join_codes(codes):
    return ', '.join(codes) or '—'


class CatalogAdmin(ReadOnlyAdminMixin, admin.ModelAdmin):
    pass


class CurriculumInline(ReadOnlyAdminMixin, admin.TabularInline):
    model = Curriculum
    fields = ('name', 'version', 'created_at')
    show_change_link = True
    extra = 0


@admin.register(AcademicArea)
class AcademicAreaAdmin(CatalogAdmin):
    list_display = ('name', 'is_active')
    list_filter = ('is_active',)
    search_fields = ('name',)


@admin.register(Career)
class CareerAdmin(CatalogAdmin):
    list_display = ('name', 'is_active', 'curriculum_count')
    list_filter = ('is_active',)
    search_fields = ('name',)
    inlines = (CurriculumInline,)

    def get_queryset(self, request):
        return super().get_queryset(request).annotate(total_curriculums=Count('curriculums'))

    @admin.display(description='Mallas', ordering='total_curriculums')
    def curriculum_count(self, obj):
        return obj.total_curriculums


@admin.register(Curriculum)
class CurriculumAdmin(CatalogAdmin):
    list_display = ('name', 'career', 'version', 'created_at')
    list_filter = ('career',)
    search_fields = ('name', 'career__name')
    list_select_related = ('career',)
    fields = ('career', 'name', 'version', 'pdf', 'created_at', 'semester_table')
    readonly_fields = ('semester_table',)

    @admin.display(description='Materias por semestre')
    def semester_table(self, obj):
        semesters = courses_by_semester(obj)
        if not semesters:
            return 'Esta malla todavía no tiene semestres registrados.'
        header = mark_safe(
            '<tr><th>Semestre</th><th>Código</th><th>Materia</th><th>Créditos</th>'
            '<th>Prerrequisitos</th><th>Materias sucesoras</th></tr>')
        rows = []
        for number, courses in semesters:
            if not courses:
                rows.append(format_html('<tr><td>{}</td><td colspan="5">Sin materias</td></tr>', number))
            for course in courses:
                rows.append(format_html(
                    '<tr><td>{}</td><td>{}</td><td>{}</td><td>{}</td><td>{}</td><td>{}</td></tr>',
                    number, course['codigo'], course['nombre'], course['creditos'],
                    join_codes(course['prerrequisitos']), join_codes(course['sucesoras'])))
        body = format_html_join('', '{}', ((row,) for row in rows))
        return format_html('<table>{}{}</table>', header, body)


@admin.register(CurriculumSemester)
class CurriculumSemesterAdmin(CatalogAdmin):
    list_display = ('curriculum', 'number')
    list_filter = ('curriculum__career', 'curriculum')
    list_select_related = ('curriculum', 'curriculum__career')


@admin.register(Course)
class CourseAdmin(CatalogAdmin):
    list_display = ('code', 'name', 'academic_area', 'credits', 'is_active')
    list_filter = ('academic_area', 'is_active')
    search_fields = ('code', 'name')
    list_select_related = ('academic_area',)


@admin.register(CurriculumCourse)
class CurriculumCourseAdmin(CatalogAdmin):
    list_display = ('course', 'curriculum', 'semester_number', 'credits', 'prerequisite_codes', 'successor_codes')
    list_filter = ('semester__curriculum__career', 'semester__curriculum', 'semester__number')
    search_fields = ('course__code', 'course__name')
    list_select_related = ('course', 'semester', 'semester__curriculum', 'semester__curriculum__career')

    def get_queryset(self, request):
        return super().get_queryset(request).prefetch_related(
            'prerequisites__predecessor__course', 'dependent_courses__curriculum_course__course')

    @admin.display(description='Malla', ordering='semester__curriculum')
    def curriculum(self, obj):
        return obj.semester.curriculum

    @admin.display(description='Semestre', ordering='semester__number')
    def semester_number(self, obj):
        return obj.semester.number

    @admin.display(description='Créditos', ordering='course__credits')
    def credits(self, obj):
        return obj.course.credits

    @admin.display(description='Prerrequisitos')
    def prerequisite_codes(self, obj):
        return join_codes(describe_curriculum_course(obj)['prerrequisitos'])

    @admin.display(description='Materias sucesoras')
    def successor_codes(self, obj):
        return join_codes(describe_curriculum_course(obj)['sucesoras'])


@admin.register(Prerequisite)
class PrerequisiteAdmin(CatalogAdmin):
    list_display = ('curriculum_course', 'predecessor')
    search_fields = (
        'curriculum_course__course__code',
        'predecessor__course__code',
    )
    list_select_related = (
        'curriculum_course',
        'curriculum_course__course',
        'predecessor',
        'predecessor__course',
    )
