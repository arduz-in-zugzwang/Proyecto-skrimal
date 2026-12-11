from apps.catalog.models import CurriculumCourse

from .models import CourseEnrollment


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
