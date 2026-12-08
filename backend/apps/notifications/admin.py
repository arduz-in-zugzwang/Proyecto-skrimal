from django import forms
from django.contrib import admin, messages
from django.db import transaction

from apps.audit.admin_mixins import AuditedAdminMixin
from apps.audit.models import AuditAction
from apps.audit.services import record_action

from .models import ANNOUNCEMENT_KINDS, Announcement, Notification, NotificationStudentCode, NotificationType


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ('title', 'kind', 'scheduled_at', 'is_active')
    list_filter = ('kind', 'is_active')
    search_fields = ('title', 'message')

    def get_queryset(self, request):
        # Los anuncios se gestionan en «Anuncios», donde cada cambio queda auditado.
        return super().get_queryset(request).exclude(kind__in=ANNOUNCEMENT_KINDS)


@admin.register(NotificationStudentCode)
class NotificationStudentCodeAdmin(admin.ModelAdmin):
    list_display = ('notification', 'student_code', 'is_read', 'read_at')
    list_filter = ('is_read',)
    list_select_related = ('notification', 'student_code')


# --- PB-15: anuncios informativos ------------------------------------------------------------

class AnnouncementForm(forms.ModelForm):
    kind = forms.ChoiceField(label='Tipo', choices=[(kind.value, kind.label) for kind in ANNOUNCEMENT_KINDS])

    class Meta:
        model = Announcement
        fields = ('title', 'message', 'kind', 'course', 'scheduled_at', 'is_active')
        labels = {
            'title': 'Título',
            'message': 'Mensaje',
            'course': 'Materia',
            'scheduled_at': 'Publicar desde',
            'is_active': 'Publicado',
        }
        help_texts = {
            'course': 'Solo para anuncios de materia: lo ven quienes la cursan en el período actual.',
            'scheduled_at': 'Opcional. Si lo dejas vacío, se muestra apenas esté publicado.',
            'is_active': 'Si lo desmarcas, los estudiantes dejan de verlo.',
        }

    def clean(self):
        data = super().clean()
        if data.get('kind') == NotificationType.COURSE and not data.get('course'):
            self.add_error('course', 'Elige la materia del anuncio.')
        if data.get('kind') == NotificationType.GENERAL:
            data['course'] = None
        return data


@admin.register(Announcement)
class AnnouncementAdmin(AuditedAdminMixin, admin.ModelAdmin):
    form = AnnouncementForm
    list_display = ('title', 'kind', 'course', 'created_at', 'published', 'sender')
    list_filter = ('kind', 'is_active')
    search_fields = ('title', 'message')
    list_select_related = ('course', 'sender')
    actions = ('publish', 'unpublish')

    @admin.display(description='Publicado', boolean=True, ordering='is_active')
    def published(self, obj):
        return obj.is_active

    def save_model(self, request, obj, form, change):
        if not change:
            obj.sender = request.user
        super().save_model(request, obj, form, change)

    def delete_model(self, request, obj):
        with transaction.atomic():
            obj.recipients.all().delete()
            super().delete_model(request, obj)

    def set_published(self, request, queryset, published):
        changed = 0
        with transaction.atomic():
            for item in queryset.filter(is_active=not published):
                item.is_active = published
                item.save(update_fields=['is_active'])
                record_action(request.user, item, AuditAction.MODIFIED,
                              changes={'estado': (not published, published)})
                changed += 1
        self.message_user(request, f'Se {"publicaron" if published else "ocultaron"} {changed} anuncio(s).',
                          messages.SUCCESS)

    @admin.action(description='Publicar los anuncios seleccionados', permissions=('change',))
    def publish(self, request, queryset):
        self.set_published(request, queryset, True)

    @admin.action(description='Ocultar los anuncios seleccionados', permissions=('change',))
    def unpublish(self, request, queryset):
        self.set_published(request, queryset, False)
