from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import AnnouncementSerializer
from .services import student_notifications, visible_announcements


class AnnouncementListView(ListAPIView):
    """GET /api/v1/announcements/: anuncios activos para el estudiante autenticado (PB-15)."""
    serializer_class = AnnouncementSerializer
    pagination_class = None

    def get_queryset(self):
        return visible_announcements(getattr(self.request, 'active_student_code', None))


class NotificationListView(APIView):
    """GET /api/v1/notifications/: anuncios generales, de materias en curso y recordatorios de evaluaciones (PB-12)."""

    def get(self, request):
        student_code = getattr(request, 'active_student_code', None)
        if student_code is None:
            raise PermissionDenied('No hay un código académico activo para esta sesión.')
        response = Response(student_notifications(student_code))
        response['Cache-Control'] = 'no-store'
        return response
