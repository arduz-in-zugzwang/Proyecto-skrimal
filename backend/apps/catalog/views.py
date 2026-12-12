from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .services import get_curriculum_data
from .personal_curriculum import get_personal_curriculum


class ActiveCurriculumView(APIView):
    """Consulta la malla del código académico autenticado."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        student_code = getattr(request, 'active_student_code', None)
        if student_code is None:
            raise PermissionDenied('No hay un código académico activo para esta sesión.')

        data = (get_personal_curriculum(student_code) if request.query_params.get('personal') == '1'
                else get_curriculum_data(student_code.curriculum))
        response = Response(data)
        response['Cache-Control'] = 'no-store'
        return response
