from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import JsonResponse
from django.middleware.csrf import get_token, rotate_token
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_GET

from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.renderers import JSONRenderer
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from .serializers import RegistrationSerializer, RegistryLookupSerializer
from .services import complete_registration, describe_code, lookup_codes


@require_GET
@never_cache
def csrf_token(request):
    return JsonResponse({'csrfToken': get_token(request)})


def jwt_unavailable(request):
    return JsonResponse({'detail': 'El servicio JWT aún no está disponible.'}, status=503)


class RegistryThrottle(AnonRateThrottle):
    rate = '30/hour'


class PublicRegistrationView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    renderer_classes = [JSONRenderer]
    throttle_classes = [RegistryThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response['Cache-Control'] = 'no-store'
        return response


class RegistryLookupView(PublicRegistrationView):
    def post(self, request):
        serializer = RegistryLookupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            codes = lookup_codes(serializer.validated_data['ci'])
        except ValidationError as error:
            return Response({'detail': error.messages[0]}, status=status.HTTP_400_BAD_REQUEST)
        return Response({'codigos': codes})


@method_decorator(csrf_protect, name='dispatch')
class RegistrationView(PublicRegistrationView):
    @transaction.atomic
    def post(self, request):
        serializer = RegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        fields = serializer.validated_data
        try:
            context = complete_registration(fields['ci'], fields['codigo'], fields['password'])
        except ValidationError as error:
            return Response({'detail': ' '.join(error.messages)}, status=status.HTTP_400_BAD_REQUEST)
        if settings.JWT_AVAILABLE:
            from .jwt_views import access_response
            from .jwt_services import issue_refresh
            rotate_token(request)
            return access_response(issue_refresh(context), context, set_cookie=True, status=201,
                                   extra={'detail': 'Cuenta creada correctamente.'})
        return Response({'detail': 'Cuenta creada correctamente.', 'contexto': describe_code(context)},
                        status=status.HTTP_201_CREATED)
