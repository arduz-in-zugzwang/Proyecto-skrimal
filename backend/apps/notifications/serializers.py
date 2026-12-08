from rest_framework import serializers

from .models import Announcement


class AnnouncementSerializer(serializers.ModelSerializer):
    titulo = serializers.CharField(source='title')
    mensaje = serializers.CharField(source='message')
    tipo = serializers.CharField(source='kind')
    materia = serializers.CharField(source='course.name', default=None)
    fecha = serializers.DateTimeField(source='created_at')

    class Meta:
        model = Announcement
        fields = ('id', 'titulo', 'mensaje', 'tipo', 'materia', 'fecha')
