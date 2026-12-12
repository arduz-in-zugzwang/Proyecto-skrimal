from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.authentication import AcademicJWTAuthentication
from apps.catalog.models import CurriculumCourse

from .models import CourseEnrollment, EnrollmentStatus
from .performance_services import performance
from .serializers import CourseDetailSerializer
from .services import get_course_detail


class ActiveGradesView(APIView):
    """Lee el intento más reciente de cada materia para el código activo."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        student_code = getattr(request, 'active_student_code', None)
        if student_code is None:
            raise PermissionDenied('No hay un código académico activo para esta sesión.')

        enrollments = CourseEnrollment.objects.filter(
            student_code=student_code,
            curriculum_course__semester__curriculum_id=student_code.curriculum_id,
        ).select_related('grade').order_by('curriculum_course_id', '-attempt_number')

        grades = {}
        for enrollment in enrollments:
            course_id = enrollment.curriculum_course_id
            accredited = enrollment.status in (
                EnrollmentStatus.PASSED, EnrollmentStatus.TRANSFERRED, EnrollmentStatus.PROFICIENCY,
            )
            if course_id in grades:
                if accredited:
                    grades[course_id]['acreditada'] = True
                continue
            grade = getattr(enrollment, 'grade', None)
            grades[course_id] = {
                'primer_parcial': grade.first_partial_grade if grade else None,
                'segundo_parcial': grade.second_partial_grade if grade else None,
                'examen_final': grade.final_exam_grade if grade else None,
                'nota_final': grade.final_grade if grade else None,
                'acreditada': accredited,
            }

        data = grades
        if request.query_params.get('resumen') == '1':
            failed_attempts = CourseEnrollment.objects.filter(
                student_code__user_id=student_code.user_id,
                status=EnrollmentStatus.FAILED,
            ).count()
            data = {'notas': grades, 'reprobaciones': failed_attempts}
        response = Response(data)
        response['Cache-Control'] = 'no-store'
        return response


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


class PerformanceView(APIView):
    """PB-10: promedios por semestre cursado, semestre actual, acumulado y avance de aprobadas."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        student_code = getattr(request, 'active_student_code', None)
        if student_code is None:
            raise PermissionDenied('No hay un código académico activo para esta sesión.')
        response = Response(performance(student_code))
        response['Cache-Control'] = 'no-store'
        return response
