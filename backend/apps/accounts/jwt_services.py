from datetime import UTC, datetime

from django.contrib.auth.hashers import make_password
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from .models import StudentCode
from .services import eligible_codes


def verify_credentials(codigo, password):
    code = StudentCode.objects.select_related('user', 'curriculum__career').filter(code=codigo).first()
    if code is None:
        make_password(password)
    elif code.user.check_password(password) and code.user.is_active and code.is_active and code.curriculum.career.is_active:
        return code
    raise AuthenticationFailed('Código o contraseña incorrectos.')


def issue_refresh(code, expires=None):
    refresh = RefreshToken.for_user(code.user)
    refresh['codigo_id'] = code.pk
    if expires is not None:
        refresh['exp'] = expires
    OutstandingToken.objects.filter(jti=refresh['jti']).update(
        expires_at=datetime.fromtimestamp(refresh['exp'], tz=UTC),
        token=str(refresh),
    )
    return refresh


def read_refresh(raw):
    if not raw:
        raise AuthenticationFailed('Inicia sesión para continuar.')
    try:
        refresh = RefreshToken(raw)
        # Serializa cambio y revocación respecto de la misma credencial.
        row = OutstandingToken.objects.select_for_update(of=('self',)).select_related('user').get(
            jti=refresh['jti'], user_id=refresh['user_id'])
        refresh.check_blacklist()
    except (TokenError, OutstandingToken.DoesNotExist, KeyError):
        raise AuthenticationFailed('El acceso ha vencido.') from None
    return refresh, row.user


def active_code(user, **criteria):
    code = eligible_codes(user).filter(**criteria).first()
    if code is None:
        raise PermissionDenied('El código no está disponible para esta cuenta.')
    return code
