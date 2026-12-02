from django.contrib import admin

from .models import AcademicPeriod, CourseEnrollment, Grade


@admin.register(AcademicPeriod)
class AcademicPeriodAdmin(admin.ModelAdmin):
    list_display = ('name', 'start_date', 'end_date')
    search_fields = ('name',)
    ordering = ('-start_date',)


@admin.register(CourseEnrollment)
class CourseEnrollmentAdmin(admin.ModelAdmin):
    list_display = (
        'student_code',
        'curriculum_course',
        'academic_period',
        'attempt_number',
        'status',
    )
    list_filter = ('status', 'academic_period', 'curriculum_course__semester')
    search_fields = (
        'student_code__code',
        'student_code__user__ci',
        'curriculum_course__course__code',
        'curriculum_course__course__name',
    )
    list_select_related = (
        'student_code',
        'student_code__user',
        'curriculum_course',
        'curriculum_course__course',
        'curriculum_course__semester',
        'academic_period',
    )


@admin.register(Grade)
class GradeAdmin(admin.ModelAdmin):
    list_display = (
        'enrollment',
        'first_partial_grade',
        'second_partial_grade',
        'final_exam_grade',
        'final_grade',
    )
    search_fields = (
        'enrollment__student_code__code',
        'enrollment__curriculum_course__course__code',
        'enrollment__curriculum_course__course__name',
    )
    list_select_related = (
        'enrollment',
        'enrollment__student_code',
        'enrollment__curriculum_course',
        'enrollment__curriculum_course__course',
    )
