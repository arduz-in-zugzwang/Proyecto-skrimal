from django.contrib import admin

from .models import AcademicEvent


@admin.register(AcademicEvent)
class AcademicEventAdmin(admin.ModelAdmin):
    list_display = ('enrollment', 'partial_number', 'event_at', 'created_at')
    list_filter = ('partial_number', 'event_at')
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
