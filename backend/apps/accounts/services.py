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
