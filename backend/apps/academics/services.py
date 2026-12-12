from apps.catalog.models import CurriculumCourse

from .models import CourseEnrollment
from .grade_calculations import calculate_grade_scenario


def get_target_scenario(student_code, node_id, mode, target=60):
    detail = get_course_detail(student_code, node_id)
    attempts = detail['intentos']
    latest = attempts[0] if attempts else None
    grade = getattr(latest, 'grade', None)
    if any(item.status in ('aprobado', 'convalidado', 'suficiencia') for item in attempts):
        raise ValueError('La materia ya está acreditada.')
    if latest and (latest.status != 'cursado' or getattr(grade, 'final_grade', None) is not None):
        raise ValueError('La materia ya está finalizada.')
    grades = [getattr(grade, field, None) for field in
              ('first_partial_grade', 'second_partial_grade', 'final_exam_grade')]
    return calculate_grade_scenario(grades, mode, target if mode == 'target' else 60)


def get_grade_scenario(student_code, enrollment_id, mode):
    enrollment = CourseEnrollment.objects.select_related('grade').get(
        pk=enrollment_id, student_code=student_code,
        curriculum_course__semester__curriculum_id=student_code.curriculum_id,
    )
    grade = getattr(enrollment, 'grade', None)
    fields = ('first_partial_grade', 'second_partial_grade', 'final_exam_grade')
    grades = [getattr(grade, field, None) for field in fields]
    return calculate_grade_scenario(grades, mode)


def get_course_detail(student_code, curriculum_course_id):
    """Recupera el nodo de la malla activa y los intentos propios, del más reciente al más antiguo."""
    nodes = CurriculumCourse.objects.filter(semester__curriculum_id=student_code.curriculum_id)
    node = nodes.select_related('course', 'semester').get(pk=curriculum_course_id)
    neighbors = nodes.select_related('course').order_by('course__code', 'pk')
    attempts = list(
        CourseEnrollment.objects.filter(student_code=student_code, curriculum_course=node)
        .select_related('academic_period', 'grade')
        .order_by('-academic_period__start_date', '-academic_period__end_date', '-pk')
    )
    latest = attempts[0] if attempts else None
    return {
        'node': node,
        'prerrequisitos': neighbors.filter(dependent_courses__curriculum_course=node),
        'sucesoras': neighbors.filter(prerequisites__predecessor=node),
        'estado_resumen': {
            'valor': latest.status,
            'origen': 'ultimo_intento_cronologico',
            'inscripcion_id': latest.pk,
        } if latest else None,
        'intentos': attempts,
    }
