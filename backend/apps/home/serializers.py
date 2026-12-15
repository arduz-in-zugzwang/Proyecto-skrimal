from rest_framework import serializers

from apps.forum.serializers import PostSerializer


class AreaSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    nombre = serializers.CharField()


class SubjectSerializer(serializers.Serializer):
    """Materia actual: ``id`` es el nodo de malla y ``materia_id`` el catálogo global."""
    id = serializers.IntegerField()
    materia_id = serializers.IntegerField()
    codigo = serializers.CharField()
    nombre = serializers.CharField()
    creditos = serializers.IntegerField()
    area = AreaSerializer()


class PeriodSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    nombre = serializers.CharField()
    etiqueta = serializers.CharField()
    inicio = serializers.CharField()
    fin = serializers.CharField()


class AverageSerializer(serializers.Serializer):
    promedio = serializers.FloatField(allow_null=True)
    creditos = serializers.IntegerField()
    materias = serializers.IntegerField()


class ProgressSerializer(serializers.Serializer):
    acreditadas = serializers.IntegerField()
    total_materias = serializers.IntegerField()
    pendientes_malla = serializers.IntegerField()
    porcentaje = serializers.FloatField(allow_null=True)


class EvaluationSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    materia = serializers.CharField()
    parcial = serializers.IntegerField()
    fecha = serializers.CharField()
    dias = serializers.IntegerField()


class CareerSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    nombre = serializers.CharField()


class CurriculumSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    nombre = serializers.CharField()
    version = serializers.IntegerField()


class ContextSerializer(serializers.Serializer):
    codigo = serializers.CharField()
    carrera = CareerSerializer()
    malla = CurriculumSerializer()


class HomeSummarySerializer(serializers.Serializer):
    contexto = ContextSerializer()
    periodo = PeriodSerializer(allow_null=True)
    materias = SubjectSerializer(many=True)
    promedio = AverageSerializer()
    progreso = ProgressSerializer()
    evaluaciones = EvaluationSerializer(many=True)
    recordatorios = EvaluationSerializer(many=True)
    publicaciones = PostSerializer(many=True)
