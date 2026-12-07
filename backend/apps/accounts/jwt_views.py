from time import time

from django.conf import settings
from django.db import transaction
from django.middleware.csrf import rotate_token
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .authentication import AcademicJWTAuthentication
from .jwt_services import active_code, issue_refresh, read_refresh, verify_credentials
from .serializers import TextIdentifier
from .services import describe_code, eligible_codes
from .views import PublicRegistrationView


COOKIE = 'skrimal_refresh'
COOKIE_PATH = '/api/v1/auth/'


class CodeInput(serializers.Serializer):
    codigo = TextIdentifier(max_length=30)


class LoginInput(CodeInput):
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=256)


def profile(user, code):
    return {'usuario': {'id': user.pk, 'nombre': user.full_name}, 'contexto': describe_code(code),
            'codigos': [describe_code(item) for item in eligible_codes(user)]}


def access_response(refresh, code, *, set_cookie=False, status=200, extra=None):
    access = refresh.access_token
    access['acceso_id'] = refresh['jti']
    access['exp'] = min(access['exp'], refresh['exp'])
    response = Response({**profile(code.user, code), 'access': str(access), 'expires_at': access['exp'], **(extra or {})}, status=status)
    response['Cache-Control'] = 'no-store'
    if set_cookie:
        response.set_cookie(COOKIE, str(refresh), max_age=max(0, refresh['exp'] - int(time())),
                            path=COOKIE_PATH, httponly=True, secure=settings.JWT_COOKIE_SECURE, samesite='Lax')
    return response


@method_decorator(csrf_protect, name='dispatch')
class CookieView(PublicRegistrationView):
    def get_authenticate_header(self, request):
        return 'Bearer'


class LoginView(CookieView):
    @transaction.atomic
    def post(self, request):
        form = LoginInput(data=request.data)
        form.is_valid(raise_exception=True)
        code = verify_credentials(**form.validated_data)
        rotate_token(request)
        return access_response(issue_refresh(code), code, set_cookie=True)


class RefreshView(CookieView):
    throttle_classes = []

    @transaction.atomic
    def post(self, request):
        refresh, user = read_refresh(request.COOKIES.get(COOKIE))
        if not user.is_active:
            raise AuthenticationFailed('El acceso ya no está vigente.')
        code = active_code(user, pk=refresh.get('codigo_id'))
        return access_response(refresh, code)


class LogoutView(CookieView):
    throttle_classes = []

    @transaction.atomic
    def post(self, request):
        try:
            refresh, _ = read_refresh(request.COOKIES.get(COOKIE))
        except AuthenticationFailed:
            pass  # El cierre también limpia cookies vencidas o revocadas.
        else:
            refresh.blacklist()
        response = Response(status=204)
        response.delete_cookie(COOKIE, path=COOKIE_PATH, samesite='Lax')
        return response


class ContextView(CookieView):
    authentication_classes = [AcademicJWTAuthentication]
    permission_classes = [IsAuthenticated]
    throttle_classes = []

    @transaction.atomic
    def post(self, request):
        form = CodeInput(data=request.data)
        form.is_valid(raise_exception=True)
        refresh, user = read_refresh(request.COOKIES.get(COOKIE))
        if user.pk != request.user.pk or refresh['jti'] != request.auth['acceso_id']:
            raise AuthenticationFailed('Las credenciales corresponden a accesos diferentes.')
        code = active_code(user, code=form.validated_data['codigo'])
        refresh.blacklist()
        return access_response(issue_refresh(code, expires=refresh['exp']), code, set_cookie=True)


class ProfileView(APIView):
    permission_classes = [IsAuthenticated]
    authentication_classes = [AcademicJWTAuthentication]

    def get(self, request):
        response = Response(profile(request.user, request.active_student_code))
        response['Cache-Control'] = 'no-store'
        return response


class CodeListView(ProfileView):
    def get(self, request):
        response = Response({'codigos': [describe_code(code) for code in eligible_codes(request.user)]})
        response['Cache-Control'] = 'no-store'
        return response
