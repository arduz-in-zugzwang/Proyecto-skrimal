from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.authentication import AcademicJWTAuthentication
from apps.catalog.models import CurriculumCourse

from .models import CourseEnrollment, EnrollmentStatus
from .performance_services import performance
from .serializers import CourseDetailSerializer, GradeScenarioInput, GradeScenarioSerializer
from .services import get_course_detail, get_grade_scenario
from .grade_rules import is_transferred
from .event_services import enrollment_for, event_dates, save_event_dates
from .serializers import EventDateInput
from .serializers import TargetGradeInput
from .services import get_target_scenario


@method_decorator(never_cache, name='dispatch')
class TargetGradeView(APIView):
    authentication_classes = [AcademicJWTAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request, curriculum_course_id):
        code = getattr(request, 'active_student_code', None)
        if code is None:
            raise PermissionDenied('No hay un código académico activo.')
        form = TargetGradeInput(data=request.query_params)
        form.is_valid(raise_exception=True)
        try:
            result = get_target_scenario(code, curriculum_course_id, **form.validated_data)
        except CurriculumCourse.DoesNotExist:
            raise NotFound('Materia no encontrada en tu malla activa.') from None
        except ValueError as error:
            raise ValidationError(str(error)) from error
        return Response(GradeScenarioSerializer(result).data)


@method_decorator(never_cache, name='dispatch')
class EventDatesView(APIView):
    authentication_classes = [AcademicJWTAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request, enrollment_id):
        return self.handle_dates(request, enrollment_id)

    def patch(self, request, enrollment_id):
        return self.handle_dates(request, enrollment_id, save=True)

    def handle_dates(self, request, pk, save=False):
        code = getattr(request, 'active_student_code', None)
        if code is None:
            raise PermissionDenied('No hay un código académico activo.')
        try:
            if save:
                form = EventDateInput(data=request.data)
                form.is_valid(raise_exception=True)
                result = save_event_dates(code, pk, form.validated_data['dates'], request.user)
            else:
                result = event_dates(enrollment_for(code, pk))
        except CourseEnrollment.DoesNotExist:
            raise NotFound('Intento no encontrado en tu carrera activa.') from None
        return Response(result)


@method_decorator(never_cache, name='dispatch')
class GradeScenarioView(APIView):
    authentication_classes = [AcademicJWTAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request, enrollment_id):
        student_code = getattr(request, 'active_student_code', None)
        if student_code is None:
            raise PermissionDenied('No hay un código académico activo para esta sesión.')
        form = GradeScenarioInput(data=request.query_params)
        form.is_valid(raise_exception=True)
        try:
            result = get_grade_scenario(student_code, enrollment_id, form.validated_data['mode'])
        except CourseEnrollment.DoesNotExist:
            raise NotFound('Intento no encontrado en tu carrera activa.') from None
        except ValueError as error:
            raise ValidationError(str(error)) from error
        return Response(GradeScenarioSerializer(result).data)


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
        ).select_related('grade').order_by('curriculum_course_id', '-academic_period__start_date',
                                          '-academic_period__end_date', '-pk')

        grades = {}
        for enrollment in enrollments:
            course_id = enrollment.curriculum_course_id
            grade = getattr(enrollment, 'grade', None)
            transferred = enrollment.status == EnrollmentStatus.TRANSFERRED or (grade is not None and is_transferred(
                grade.first_partial_grade, grade.second_partial_grade, grade.final_exam_grade, grade.final_grade))
            accredited = enrollment.status in (
                EnrollmentStatus.PASSED, EnrollmentStatus.TRANSFERRED, EnrollmentStatus.PROFICIENCY,
            ) or transferred
            if course_id in grades:
                if accredited:
                    grades[course_id]['acreditada'] = True
                if transferred:
                    grades[course_id]['convalidada'] = True
                continue
            grade = getattr(enrollment, 'grade', None)
            grades[course_id] = {
                'primer_parcial': grade.first_partial_grade if grade else None,
                'segundo_parcial': grade.second_partial_grade if grade else None,
                'examen_final': grade.final_exam_grade if grade else None,
                'nota_final': grade.final_grade if grade else None,
                'acreditada': accredited,
                'convalidada': transferred,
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
