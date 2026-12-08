from rest_framework.generics import ListAPIView

from .serializers import AnnouncementSerializer
from .services import visible_announcements


class AnnouncementListView(ListAPIView):
    """GET /api/v1/announcements/: anuncios activos para el estudiante autenticado (PB-15)."""
    serializer_class = AnnouncementSerializer
    pagination_class = None

    def get_queryset(self):
        return visible_announcements(getattr(self.request, 'active_student_code', None))
