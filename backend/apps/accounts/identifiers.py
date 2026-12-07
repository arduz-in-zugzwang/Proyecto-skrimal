import re

from django.core.exceptions import ValidationError


def canonical_ci(ci, complement=''):
    """Representación usada tanto por la precarga como por los formularios."""
    if not isinstance(ci, str) or not isinstance(complement, str):
        raise ValidationError('El carnet y el complemento deben ser texto.')
    number = ci.strip()
    suffix = complement.strip()
    if not re.fullmatch(r'[0-9]+', number):
        raise ValidationError('Ingresa el número de carnet con sus ceros iniciales.')
    if suffix and not re.fullmatch(r'[A-Za-z0-9]+', suffix):
        raise ValidationError('El complemento solo admite letras y números.')
    value = f'{number}-{suffix.upper()}' if suffix else number
    if len(value) > 50:
        raise ValidationError('El carnet con su complemento supera los 50 caracteres.')
    return value
