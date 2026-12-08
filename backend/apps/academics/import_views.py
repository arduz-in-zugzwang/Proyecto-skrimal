"""Rutas que usa la extensión para enviar las notas leídas de UPBnet."""
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.authentication import AcademicJWTAuthentication

from .import_serializers import ImportInput, VerifyInput
from .import_services import import_grades, verify


class ExtensionImportView(APIView):
    authentication_classes = [AcademicJWTAuthentication]
    permission_classes = [IsAuthenticated]


class VerifyImportView(ExtensionImportView):
    """POST /api/v1/academic-records/import/verify/: en qué carreras coinciden las notas (no guarda)."""

    def post(self, request):
        form = VerifyInput(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        return Response(verify(request.user, data['estudiante_en_pagina'], data['gestiones']))


class ImportView(ExtensionImportView):
    """POST /api/v1/academic-records/import/: verifica otra vez y guarda las notas."""

    def post(self, request):
        form = ImportInput(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        return Response(import_grades(request.user, data['codigo_estudiante'],
                                      data['estudiante_en_pagina'], data['gestiones']))
