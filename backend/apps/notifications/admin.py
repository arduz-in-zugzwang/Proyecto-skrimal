from django.contrib import admin

from .models import Notification, NotificationStudentCode


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ('title', 'kind', 'scheduled_at', 'is_active')
    list_filter = ('kind', 'is_active')
    search_fields = ('title', 'message')


@admin.register(NotificationStudentCode)
class NotificationStudentCodeAdmin(admin.ModelAdmin):
    list_display = ('notification', 'student_code', 'is_read', 'read_at')
    list_filter = ('is_read',)
    list_select_related = ('notification', 'student_code')
