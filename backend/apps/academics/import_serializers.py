from rest_framework import serializers

from .import_services import TERM_PATTERN


def grade_field():
    return serializers.IntegerField(min_value=0, max_value=100, allow_null=True, required=False)


def absence_field():
    return serializers.IntegerField(min_value=0, max_value=999, allow_null=True, required=False)


class SubjectInput(serializers.Serializer):
    nombre = serializers.CharField(max_length=250)
    n1p = grade_field()
    n2p = grade_field()
    n3p = grade_field()       # UPBnet la muestra, pero calificaciones no tiene esa columna
    npf = grade_field()
    nfinal = grade_field()
    f1p = absence_field()
    f2p = absence_field()
    f3p = absence_field()     # ídem
    fpf = absence_field()


class TermInput(serializers.Serializer):
    gestion = serializers.RegexField(TERM_PATTERN, error_messages={'invalid': 'Gestión no válida.'})
    materias = SubjectInput(many=True, max_length=40)


class VerifyInput(serializers.Serializer):
    estudiante_en_pagina = serializers.CharField(max_length=250, allow_blank=True)
    gestiones = TermInput(many=True, allow_empty=False, max_length=40)


class ImportInput(VerifyInput):
    codigo_estudiante = serializers.CharField(max_length=30)
    gestion_actual = serializers.RegexField(TERM_PATTERN, required=False)
    origen = serializers.CharField(max_length=30, required=False)
    capturado_en = serializers.DateTimeField(required=False)
