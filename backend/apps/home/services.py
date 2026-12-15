"""PB-25: datos de solo lectura para el resumen de Inicio.

El módulo no define modelos ni migraciones. El período vigente se obtiene del
calendario oficial y las materias se limitan a las inscripciones en estado
``TAKEN`` del código académico activo.
"""
from zoneinfo import ZoneInfo

from django.utils import timezone

from apps.academics.models import AcademicPeriod, CourseEnrollment, EnrollmentStatus
from apps.academics.performance_services import (
    latest_attempts, official_progress, period_label, weighted_average,
)
from apps.forum.services import visible_posts
from apps.notifications.services import upcoming_reminders

LA_PAZ = ZoneInfo('America/La_Paz')


def _today():
    return timezone.localdate(timezone=LA_PAZ)


def _period_data(period):
    return {
        'id': period.pk,
        'nombre': period.name,
        'etiqueta': period_label(period.name),
        'inicio': period.start_date.isoformat(),
        'fin': period.end_date.isoformat(),
    }


def _subject_data(enrollment):
    node = enrollment.curriculum_course
    course = node.course
    return {
        'id': node.pk,
        'materia_id': course.pk,
        'codigo': course.code,
        'nombre': course.name,
        'creditos': course.credits,
        'area': {'id': course.academic_area_id, 'nombre': course.academic_area.name},
    }


def current_academic_snapshot(student_code):
    """Período vigente, materias actuales e inscripciones que las respaldan.

    El calendario oficial define el período y ``TAKEN`` define las materias. Si
    varios períodos están vigentes, se prefiere el más reciente con materias en
    curso; si ninguno tiene, se conserva el período vigente más reciente.
    """
    today = _today()
    active_periods = list(AcademicPeriod.objects.filter(
        start_date__lte=today, end_date__gte=today,
    ).order_by('-start_date', '-id'))
    if not active_periods:
        return {'periodo': None, 'materias': [], 'enrollments': []}

    enrollments = list(CourseEnrollment.objects.filter(
        student_code=student_code,
        curriculum_course__semester__curriculum_id=student_code.curriculum_id,
        academic_period__in=active_periods,
        status=EnrollmentStatus.TAKEN,
    ).select_related(
        'academic_period', 'curriculum_course__course__academic_area',
    ).order_by('curriculum_course__course__name', 'curriculum_course__course__code', 'pk'))

    by_period = {}
    for enrollment in enrollments:
        by_period.setdefault(enrollment.academic_period_id, []).append(enrollment)
    period = next((item for item in active_periods if item.pk in by_period), active_periods[0])
    current = by_period.get(period.pk, [])

    courses = {}
    for enrollment in current:
        course = enrollment.curriculum_course.course
        courses.setdefault(course.pk, _subject_data(enrollment))

    return {
        'periodo': _period_data(period),
        'materias': sorted(courses.values(), key=lambda course: (course['nombre'].casefold(), course['codigo'])),
        'enrollments': current,
    }


def current_academic_context(student_code):
    """Período vigente y materias actuales, sin exponer las inscripciones internas."""
    snapshot = current_academic_snapshot(student_code)
    return {'periodo': snapshot['periodo'], 'materias': snapshot['materias']}


def completed_average(student_code):
    """Promedio acumulado oficial de los períodos ya concluidos.

    Excluye el período vigente y cualquier período futuro. Reutiliza el último
    intento y la ponderación de PB-10/PB-19 sin modificar su contrato.
    """
    enrollments = CourseEnrollment.objects.filter(
        student_code=student_code,
        curriculum_course__semester__curriculum_id=student_code.curriculum_id,
        academic_period__end_date__lt=_today(),
    ).select_related(
        'academic_period', 'grade', 'curriculum_course__course',
    ).order_by('academic_period__start_date', 'academic_period_id', 'pk')
    return weighted_average(latest_attempts(enrollments).values())


def degree_progress(student_code):
    """Avance oficial de PB-18, con una acreditación única por materia curricular."""
    enrollments = CourseEnrollment.objects.filter(
        student_code=student_code,
        curriculum_course__semester__curriculum_id=student_code.curriculum_id,
    ).select_related('academic_period', 'curriculum_course__course')
    return official_progress(student_code.curriculum_id, enrollments)


def upcoming_evaluations(student_code, enrollment_ids=None):
    """Evaluaciones de hoy y futuras, con materia, parcial, fecha y días restantes.

    ``enrollment_ids`` limita el resultado a las inscripciones actuales para que
    una evaluación de un período anterior no aparezca en Inicio.
    """
    allowed = None if enrollment_ids is None else set(enrollment_ids)
    today = _today()
    evaluations = []
    for event in upcoming_reminders(student_code):
        if allowed is not None and event.enrollment_id not in allowed:
            continue
        event_date = timezone.localtime(event.event_at, LA_PAZ).date()
        evaluations.append({
            'id': event.pk,
            'materia': event.enrollment.curriculum_course.course.name,
            'parcial': event.partial_number,
            'fecha': event_date.isoformat(),
            'dias': (event_date - today).days,
        })
    return evaluations


def reminders_for_tomorrow(student_code, enrollment_ids=None):
    """Subconjunto de evaluaciones que ocurre exactamente un día después de hoy."""
    return [evaluation for evaluation in upcoming_evaluations(student_code, enrollment_ids)
            if evaluation['dias'] == 1]


def recent_posts_for_courses(course_ids, limit=3):
    """Publicaciones recientes limitadas a las materias indicadas."""
    if not course_ids:
        return []
    return visible_posts(course_ids=course_ids, limit=limit)


def recent_posts_for_current_courses(student_code, limit=3):
    """Publicaciones más recientes de las materias que cursa el código activo."""
    snapshot = current_academic_snapshot(student_code)
    return recent_posts_for_courses([course['materia_id'] for course in snapshot['materias']], limit)


def _context_data(student_code):
    curriculum = student_code.curriculum
    career = curriculum.career
    return {
        'codigo': student_code.code,
        'carrera': {'id': career.pk, 'nombre': career.name},
        'malla': {'id': curriculum.pk, 'nombre': curriculum.name, 'version': curriculum.version},
    }


def _progress_summary(progress):
    return {key: progress[key] for key in ('acreditadas', 'total_materias', 'pendientes_malla', 'porcentaje')}


def home_summary(student_code):
    """Resumen de Inicio reutilizando los helpers de PB-10/PB-18/PB-19/PB-12/PB-13."""
    snapshot = current_academic_snapshot(student_code)
    enrollment_ids = [enrollment.pk for enrollment in snapshot['enrollments']]
    course_ids = [course['materia_id'] for course in snapshot['materias']]
    evaluations = upcoming_evaluations(student_code, enrollment_ids) if enrollment_ids else []
    return {
        'contexto': _context_data(student_code),
        'periodo': snapshot['periodo'],
        'materias': snapshot['materias'],
        'promedio': completed_average(student_code),
        'progreso': _progress_summary(degree_progress(student_code)),
        'evaluaciones': evaluations,
        'recordatorios': [evaluation for evaluation in evaluations if evaluation['dias'] == 1],
        'publicaciones': recent_posts_for_courses(course_ids),
    }
