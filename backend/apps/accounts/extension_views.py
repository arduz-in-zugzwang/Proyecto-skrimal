"""Inicio de sesión para la extensión del navegador (sin cookies).

La extensión corre en otro origen (chrome-extension:// o moz-extension://), por eso no puede
usar la cookie de renovación ni pasar la verificación de origen CSRF del login web. Aquí recibe
los dos tokens en el cuerpo de la respuesta y envía el de acceso como Authorization: Bearer.
Como no se usan cookies, CSRF no aplica. Las reglas de acceso son las mismas del login web.
"""
from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.response import Response

from .jwt_services import active_code, issue_refresh, read_refresh, verify_credentials
from .jwt_views import LoginInput, access_response
from .views import PublicRegistrationView


class RefreshInput(serializers.Serializer):
    refresh = serializers.CharField(max_length=2000, trim_whitespace=False)


class ExtensionView(PublicRegistrationView):
    def get_authenticate_header(self, request):
        return 'Bearer'


class ExtensionLoginView(ExtensionView):
    @transaction.atomic
    def post(self, request):
        form = LoginInput(data=request.data)
        form.is_valid(raise_exception=True)
        code = verify_credentials(**form.validated_data)
        refresh = issue_refresh(code)
        return access_response(refresh, code, extra={'refresh': str(refresh)})


class ExtensionRefreshView(ExtensionView):
    throttle_classes = []

    @transaction.atomic
    def post(self, request):
        form = RefreshInput(data=request.data)
        form.is_valid(raise_exception=True)
        refresh, user = read_refresh(form.validated_data['refresh'])
        if not user.is_active:
            raise AuthenticationFailed('El acceso ya no está vigente.')
        code = active_code(user, pk=refresh.get('codigo_id'))
        return access_response(refresh, code)


class ExtensionLogoutView(ExtensionView):
    throttle_classes = []

    @transaction.atomic
    def post(self, request):
        form = RefreshInput(data=request.data)
        if form.is_valid():
            try:
                refresh, _ = read_refresh(form.validated_data['refresh'])
            except AuthenticationFailed:
                pass  # Ya estaba vencido o revocado.
            else:
                refresh.blacklist()
        return Response(status=204)
