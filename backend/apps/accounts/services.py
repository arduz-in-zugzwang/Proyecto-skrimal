from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction

from .models import StudentCode, User


STUDENT_ROLE = 'Estudiante'
UNAVAILABLE = 'No se puede registrar con los datos ingresados.'


def eligible_codes(user):
    return StudentCode.objects.filter(
        user=user, user__is_active=True, is_active=True, curriculum__career__is_active=True,
    ).select_related('curriculum__career')


def registration_candidate(ci, *, lock=False):
    users = User.objects.filter(ci=ci, role__name=STUDENT_ROLE, is_active=True,
                                is_staff=False, is_superuser=False)
    if lock:
        users = users.select_for_update(of=('self',))
    user = users.first()
    if user is None or user.has_usable_password() or user.groups.exists() or user.user_permissions.exists():
        raise ValidationError(UNAVAILABLE)
    return user


def describe_code(code):
    return {'codigo': code.code, 'carrera': code.curriculum.career.name,
            'malla': code.curriculum.name, 'id_malla': code.curriculum_id}


def lookup_codes(ci):
    codes = [describe_code(code) for code in eligible_codes(registration_candidate(ci))]
    if not codes:
        raise ValidationError(UNAVAILABLE)
    return codes


@transaction.atomic
def complete_registration(ci, codigo, password):
    user = registration_candidate(ci, lock=True)
    code = eligible_codes(user).select_for_update().filter(code=codigo).first()
    if code is None:
        raise ValidationError(UNAVAILABLE)
    validate_password(password, user=user)
    user.set_password(password)
    user.save(update_fields=['password'])
    return code


# --- PB-15: bloquear y restablecer el acceso -------------------------------------------------

REASON_REQUIRED = 'Debes escribir el motivo.'
OWN_ACCOUNT = 'No puedes desactivar tu propia cuenta.'


def end_sessions(user):
    """Revoca todos los tokens de la cuenta: las sesiones abiertas dejan de funcionar."""
    from django.conf import settings
    if not settings.JWT_AVAILABLE:
        return
    from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
    for token in OutstandingToken.objects.filter(user=user, blacklistedtoken__isnull=True):
        BlacklistedToken.objects.get_or_create(token=token)


@transaction.atomic
def set_account_status(user, *, active, reason, actor):
    """Desactiva o reactiva una cuenta con motivo obligatorio y la registra en la auditoría.

    Devuelve False si la cuenta ya estaba en ese estado.
    """
    from apps.audit.models import AuditAction
    from apps.audit.services import record_action

    reason = (reason or '').strip()
    if not reason:
        raise ValidationError(REASON_REQUIRED)
    if not active and user.pk == actor.pk:
        raise ValidationError(OWN_ACCOUNT)
    user = User.objects.select_for_update().get(pk=user.pk)
    if user.is_active == active:
        return False
    user.is_active = active
    user.save(update_fields=['is_active'])
    if not active:
        end_sessions(user)
    record_action(actor, user, AuditAction.REACTIVATED if active else AuditAction.DEACTIVATED,
                  reason=reason, changes={'estado_usuario': (not active, active)})
    return True
