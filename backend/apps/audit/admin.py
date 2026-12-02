from django.contrib import admin

from .models import Audit, AuditDetail


class ViewOnly:
    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class AuditDetailInline(ViewOnly, admin.TabularInline):
    model = AuditDetail
    fields = ('field_name', 'old_value', 'new_value')
    extra = 0


@admin.register(Audit)
class AuditAdmin(ViewOnly, admin.ModelAdmin):
    list_display = ('action_at', 'entity', 'record_id', 'action', 'actor', 'source')
    list_filter = ('action', 'entity', 'source')
    list_select_related = ('actor',)
    search_fields = ('entity', 'actor__ci', '=record_id')
    inlines = (AuditDetailInline,)
