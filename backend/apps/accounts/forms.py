from django import forms
from django.contrib.auth.forms import UserChangeForm, UserCreationForm

from .models import User


class CustomUserCreationForm(UserCreationForm):
    class Meta(UserCreationForm.Meta):
        model = User
        fields = ('ci', 'full_name', 'role')


class CustomUserChangeForm(UserChangeForm):
    class Meta(UserChangeForm.Meta):
        model = User
        fields = (
            'ci',
            'full_name',
            'role',
            'is_active',
            'is_staff',
            'is_superuser',
            'groups',
            'user_permissions',
        )


class AccountStatusForm(forms.Form):
    """PB-15: el motivo es obligatorio para desactivar o reactivar una cuenta."""
    motivo = forms.CharField(
        label='Motivo', max_length=500, widget=forms.Textarea(attrs={'rows': 3, 'cols': 60}),
        error_messages={'required': 'Debes escribir el motivo.'},
    )
