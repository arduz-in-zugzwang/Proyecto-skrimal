from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.token_blacklist.models import OutstandingToken

from .services import eligible_codes


class AcademicJWTAuthentication(JWTAuthentication):
    """Resuelve contexto y permisos en la base antes de cada lectura protegida."""
    def authenticate(self, request):
        result = super().authenticate(request)
        if result is None:
            return None
        user, token = result
        code = eligible_codes(user).filter(pk=token.get('codigo_id')).first()
        live_session = OutstandingToken.objects.filter(
            jti=token.get('acceso_id'), user=user, blacklistedtoken__isnull=True,
        ).exists()
        if code is None or not live_session:
            raise AuthenticationFailed('El acceso académico ya no está vigente.')
        request.active_student_code = code
        return user, token
