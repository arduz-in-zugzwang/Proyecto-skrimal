"""PB-10: promedios por semestre cursado, promedio acumulado y avance de materias aprobadas.

Un "semestre" es un periodo regular en el que el estudiante tuvo materias (1ro, 2do, ...).
Las materias de verano o invierno se suman al semestre regular anterior.
"""
import re

from .import_services import normalize
from .models import CourseEnrollment, EnrollmentStatus

ACCREDITED = (EnrollmentStatus.PASSED, EnrollmentStatus.TRANSFERRED, EnrollmentStatus.PROFICIENCY)
INTENSIVE = ('VERANO', 'INVIERNO')
LABELS = (  # nombre del periodo -> etiqueta corta del gráfico
    (re.compile(r'^PRIMERO\s*(\d{4})$'), r'\1-I'),
    (re.compile(r'^SEGUNDO\s*(\d{4})$'), r'\1-II'),
)


def period_label(name):
    """'PRIMERO2025' -> '2025-I', 'SEGUNDO2025' -> '2025-II'; otro formato se deja igual."""
    clean = normalize(name)
    for pattern, label in LABELS:
        if pattern.match(clean):
            return pattern.sub(label, clean)
    return name


def weighted_average(enrollments):
    """Promedio ponderado por créditos de las materias con nota final."""
    graded = [(e.grade.final_grade, e.curriculum_course.course.credits) for e in enrollments
              if getattr(e, 'grade', None) is not None and e.grade.final_grade is not None]
    credits = sum(credit for _, credit in graded)
    value = round(sum(grade * credit for grade, credit in graded) / credits, 2) if credits else None
    return {'promedio': value, 'creditos': credits, 'materias': len(graded)}


def group_by_semester(enrollments):
    semesters, before_first = [], []
    for enrollment in enrollments:
        period = enrollment.academic_period
        if any(word in normalize(period.name) for word in INTENSIVE):
            (semesters[-1]['inscripciones'] if semesters else before_first).append(enrollment)
        elif semesters and semesters[-1]['periodo'] == period:
            semesters[-1]['inscripciones'].append(enrollment)
        else:
            semesters.append({'periodo': period, 'inscripciones': [enrollment]})
    if semesters:
        semesters[0]['inscripciones'][:0] = before_first
    return semesters


def performance(student_code):
    enrollments = list(CourseEnrollment.objects.filter(
        student_code=student_code,
        curriculum_course__semester__curriculum_id=student_code.curriculum_id,
    ).select_related('academic_period', 'grade', 'curriculum_course__course')
     .order_by('academic_period__start_date', 'academic_period_id', 'pk'))

    semesters = []
    approved = set()
    for number, group in enumerate(group_by_semester(enrollments), start=1):
        items = group['inscripciones']
        approved.update(e.curriculum_course_id for e in items if e.status in ACCREDITED)
        semesters.append({
            'numero': number,
            'periodo': group['periodo'].name,
            'etiqueta': period_label(group['periodo'].name),
            **weighted_average(items),
            'en_curso': any(e.status == EnrollmentStatus.TAKEN for e in items),
            'aprobadas_acumuladas': len(approved),
        })

    # El semestre actual es el último si todavía tiene materias en curso.
    current = semesters.pop() if semesters and semesters[-1]['en_curso'] else None
    latest = {}
    for enrollment in enrollments:  # último intento de cada materia
        previous = latest.get(enrollment.curriculum_course_id)
        if previous is None or enrollment.attempt_number > previous.attempt_number:
            latest[enrollment.curriculum_course_id] = enrollment
    return {
        'semestres': semesters,
        'actual': current,
        'acumulado': weighted_average(latest.values()),
    }
