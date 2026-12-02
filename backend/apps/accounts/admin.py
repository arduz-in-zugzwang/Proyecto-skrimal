from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .forms import CustomUserChangeForm, CustomUserCreationForm
from .models import Role, StudentCode, User


@admin.register(Role)
class RoleAdmin(admin.ModelAdmin):
    list_display = ('name',)
    search_fields = ('name',)


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    add_form = CustomUserCreationForm
    form = CustomUserChangeForm
    model = User

    list_display = ('ci', 'full_name', 'role', 'is_active', 'is_staff')
    list_filter = ('role', 'is_active', 'is_staff', 'is_superuser')
    search_fields = ('ci', 'full_name')
    ordering = ('full_name', 'ci')
    list_select_related = ('role',)
    filter_horizontal = ('groups', 'user_permissions')
    readonly_fields = ('last_login', 'date_joined')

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
