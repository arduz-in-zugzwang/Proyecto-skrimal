from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.authentication import AcademicJWTAuthentication
from apps.catalog.models import CurriculumCourse

from .serializers import CourseDetailSerializer
from .services import get_course_detail


@method_decorator(never_cache, name='dispatch')
class ActiveCourseDetailView(APIView):
    authentication_classes = [AcademicJWTAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request, curriculum_course_id):
        student_code = getattr(request, 'active_student_code', None)
        if student_code is None:
            raise PermissionDenied('No hay un código académico activo para esta sesión.')
        try:
            detail = get_course_detail(student_code, curriculum_course_id)
        except CurriculumCourse.DoesNotExist:
            raise NotFound('Materia no encontrada en la malla activa.') from None
        return Response(CourseDetailSerializer(detail).data)
