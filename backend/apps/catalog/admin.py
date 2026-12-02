from django.contrib import admin

from .models import (
    AcademicArea,
    Career,
    Course,
    Curriculum,
    CurriculumCourse,
    CurriculumSemester,
    Prerequisite,
)


@admin.register(AcademicArea)
class AcademicAreaAdmin(admin.ModelAdmin):
    list_display = ('name', 'is_active')
    list_filter = ('is_active',)
    search_fields = ('name',)


@admin.register(Career)
class CareerAdmin(admin.ModelAdmin):
    list_display = ('name', 'is_active')
    list_filter = ('is_active',)
    search_fields = ('name',)


@admin.register(Curriculum)
class CurriculumAdmin(admin.ModelAdmin):
    list_display = ('name', 'career', 'version', 'created_at')
    list_filter = ('career',)
    search_fields = ('name', 'career__name')
    list_select_related = ('career',)


@admin.register(CurriculumSemester)
class CurriculumSemesterAdmin(admin.ModelAdmin):
    list_display = ('curriculum', 'number')
    list_filter = ('curriculum__career', 'curriculum')
    list_select_related = ('curriculum', 'curriculum__career')


@admin.register(Course)
class CourseAdmin(admin.ModelAdmin):
    list_display = ('code', 'name', 'academic_area', 'credits', 'is_active')
    list_filter = ('academic_area', 'is_active')
    search_fields = ('code', 'name')
    list_select_related = ('academic_area',)


@admin.register(CurriculumCourse)
class CurriculumCourseAdmin(admin.ModelAdmin):
    list_display = ('course', 'semester')
    list_filter = ('semester__curriculum__career', 'semester__curriculum', 'semester')
    search_fields = ('course__code', 'course__name')
    list_select_related = ('course', 'semester', 'semester__curriculum')


@admin.register(Prerequisite)
class PrerequisiteAdmin(admin.ModelAdmin):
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
