from rest_framework import serializers

from .grade_calculations import total_absences


class CourseReferenceSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    codigo = serializers.CharField(source='course.code')
    nombre = serializers.CharField(source='course.name')


class PeriodSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    nombre = serializers.CharField(source='name')
    inicio = serializers.DateField(source='start_date')
    fin = serializers.DateField(source='end_date')


class MarksSerializer(serializers.Serializer):
    parcial_1 = serializers.IntegerField(source='first_partial_grade', allow_null=True)
    parcial_2 = serializers.IntegerField(source='second_partial_grade', allow_null=True)
    examen_final = serializers.IntegerField(source='final_exam_grade', allow_null=True)
    final = serializers.IntegerField(source='final_grade', allow_null=True)


class AbsencesSerializer(serializers.Serializer):
    parcial_1 = serializers.IntegerField(source='first_partial_absences', allow_null=True)
    parcial_2 = serializers.IntegerField(source='second_partial_absences', allow_null=True)
    examen_final = serializers.IntegerField(source='final_exam_absences', allow_null=True)
    total = serializers.SerializerMethodField()

    def get_total(self, grade):
        return total_absences(grade)


class GradeSerializer(serializers.Serializer):
    notas = MarksSerializer(source='*')
    faltas = AbsencesSerializer(source='*')


class AttemptSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    numero = serializers.IntegerField(source='attempt_number')
    periodo = PeriodSerializer(source='academic_period')
    estado_registrado = serializers.CharField(source='status')
    calificacion = GradeSerializer(source='grade', allow_null=True)


class StatusSummarySerializer(serializers.Serializer):
    valor = serializers.CharField()
    origen = serializers.CharField()
    inscripcion_id = serializers.IntegerField()


class CourseDetailSerializer(serializers.Serializer):
    id = serializers.IntegerField(source='node.pk')
    materia_id = serializers.IntegerField(source='node.course_id')
    codigo = serializers.CharField(source='node.course.code')
    nombre = serializers.CharField(source='node.course.name')
    descripcion = serializers.CharField(source='node.course.description', allow_null=True)
    semestre_original = serializers.IntegerField(source='node.semester.number')
    creditos = serializers.IntegerField(source='node.course.credits')
    prerrequisitos = CourseReferenceSerializer(many=True)
    sucesoras = CourseReferenceSerializer(many=True)
    estado_resumen = StatusSummarySerializer(allow_null=True)
    intentos = AttemptSerializer(many=True)


class GradeScenarioInput(serializers.Serializer):
    mode = serializers.ChoiceField(choices=('minimum', 'maximum'))


class TargetGradeInput(serializers.Serializer):
    mode = serializers.ChoiceField(choices=('minimum', 'maximum', 'target'))
    target = serializers.IntegerField(min_value=0, max_value=100, required=False)

    def validate(self, attrs):
        if attrs['mode'] == 'target' and 'target' not in attrs:
            raise serializers.ValidationError('Ingresa una nota objetivo entre 0 y 100.')
        return attrs


class EventDateInput(serializers.Serializer):
    dates = serializers.DictField(child=serializers.DateField(), allow_empty=False)

    def validate_dates(self, value):
        if any(key not in ('1', '2', '3') for key in value):
            raise serializers.ValidationError('Parcial no válido.')
        return {int(key): day for key, day in value.items()}


class GradeScenarioSerializer(serializers.Serializer):
    values = serializers.ListField(child=serializers.IntegerField())
    average = serializers.IntegerField()
    possible = serializers.BooleanField()
