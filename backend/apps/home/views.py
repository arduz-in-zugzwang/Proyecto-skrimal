from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import HomeSummarySerializer
from .services import home_summary


class HomeSummaryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        code = getattr(request, 'active_student_code', None)
        if code is None:
            raise PermissionDenied('No hay un código académico activo para esta sesión.')
        return Response(HomeSummarySerializer(home_summary(code)).data,
                        headers={'Cache-Control': 'no-store'})
