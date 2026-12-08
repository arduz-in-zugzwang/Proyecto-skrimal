from django.db import transaction

from .models import AuditAction
from .services import form_changes, record_action


class AuditedAdminMixin:
    """Registra en la auditoría las altas, ediciones y eliminaciones hechas desde Django Admin."""

    def save_model(self, request, obj, form, change):
        before = type(obj)._default_manager.get(pk=obj.pk) if change else None
        super().save_model(request, obj, form, change)
        changes = form_changes(form, before, obj)
        if change and not changes:
            return
        record_action(request.user, obj, AuditAction.MODIFIED if change else AuditAction.CREATED, changes=changes)

    def delete_model(self, request, obj):
        with transaction.atomic():
            record_action(request.user, obj, AuditAction.DELETED)
            super().delete_model(request, obj)

    def delete_queryset(self, request, queryset):
        with transaction.atomic():
            for obj in queryset:
                self.delete_model(request, obj)
