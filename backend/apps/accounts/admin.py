from django.contrib import admin, messages
from django.contrib.admin.helpers import ACTION_CHECKBOX_NAME
from django.contrib.auth.admin import UserAdmin
from django.core.exceptions import ValidationError
from django.template.response import TemplateResponse

from apps.audit.admin_mixins import AuditedAdminMixin

from .forms import AccountStatusForm, CustomUserChangeForm, CustomUserCreationForm
from .models import Role, StudentCode, User
from .services import set_account_status


@admin.register(Role)
class RoleAdmin(admin.ModelAdmin):
    list_display = ('name',)
    search_fields = ('name',)


@admin.register(User)
class CustomUserAdmin(AuditedAdminMixin, UserAdmin):
    add_form = CustomUserCreationForm
    form = CustomUserChangeForm
    model = User
    actions = ('deactivate_accounts', 'reactivate_accounts')

    list_display = ('ci', 'full_name', 'role', 'account_status', 'is_staff')
    list_filter = ('role', 'is_active', 'is_staff', 'is_superuser')
    search_fields = ('ci', 'full_name')
    ordering = ('full_name', 'ci')
    list_select_related = ('role',)
    filter_horizontal = ('groups', 'user_permissions')
    readonly_fields = ('last_login', 'date_joined')

    # --- PB-15: el estado solo cambia con las acciones, que exigen un motivo ---

    def get_readonly_fields(self, request, obj=None):
        fields = super().get_readonly_fields(request, obj)
        return (*fields, 'is_active') if obj else fields

    @admin.display(description='Estado de la cuenta', ordering='is_active')
    def account_status(self, obj):
        return 'Activa' if obj.is_active else 'Desactivada'

    @admin.action(description='Desactivar las cuentas seleccionadas', permissions=('change',))
    def deactivate_accounts(self, request, queryset):
        return self.change_status(request, queryset, active=False)

    @admin.action(description='Reactivar las cuentas seleccionadas', permissions=('change',))
    def reactivate_accounts(self, request, queryset):
        return self.change_status(request, queryset, active=True)

    def change_status(self, request, queryset, *, active):
        form = AccountStatusForm(request.POST if 'confirmar' in request.POST else None)
        if form.is_valid():
            changed = 0
            for user in queryset:
                try:
                    changed += set_account_status(user, active=active, reason=form.cleaned_data['motivo'],
                                                  actor=request.user)
                except ValidationError as error:
                    self.message_user(request, f'{user}: {error.messages[0]}', messages.ERROR)
            verb = 'reactivaron' if active else 'desactivaron'
            self.message_user(request, f'Se {verb} {changed} cuenta(s).', messages.SUCCESS)
            return None
        return TemplateResponse(request, 'admin/accounts/user/change_status.html', {
            **self.admin_site.each_context(request),
            'title': 'Reactivar cuentas' if active else 'Desactivar cuentas',
            'opts': self.model._meta,
            'form': form,
            'users': queryset,
            'active': active,
            'action': request.POST.get('action'),
            'action_checkbox_name': ACTION_CHECKBOX_NAME,
        })

    fieldsets = (
        (None, {'fields': ('ci', 'password')}),
        ('Personal information', {'fields': ('full_name', 'role')}),
        (
            'Permissions',
            {
                'fields': (
                    'is_active',
                    'is_staff',
                    'is_superuser',
                    'groups',
                    'user_permissions',
                )
            },
        ),
        ('Important dates', {'fields': ('last_login', 'date_joined')}),
    )
    add_fieldsets = (
        (
            None,
            {
                'classes': ('wide',),
                'fields': (
                    'ci',
                    'full_name',
                    'role',
                    'password1',
                    'password2',
                    'is_active',
                    'is_staff',
                ),
            },
        ),
    )


@admin.register(StudentCode)
class StudentCodeAdmin(admin.ModelAdmin):
    list_display = ('code', 'user', 'curriculum', 'is_active')
    list_filter = ('is_active', 'curriculum__career', 'curriculum')
    search_fields = (
        'code',
        'user__ci',
        'user__full_name',
        'curriculum__name',
    )
    list_select_related = ('user', 'curriculum', 'curriculum__career')
