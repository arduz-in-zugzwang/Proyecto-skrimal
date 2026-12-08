class ReadOnlyAdminMixin:
    """Solo consulta: Django Admin rechaza en el servidor (403) cualquier alta, edición o borrado."""

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
