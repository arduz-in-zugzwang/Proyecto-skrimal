"""PB-10 y PB-19: promedios por semestre cursado, promedio acumulado y avance de materias aprobadas.

Un "semestre" es un periodo regular en el que el estudiante tuvo materias (1ro, 2do, ...).
Las materias de verano o invierno se suman al semestre regular anterior.
PB-19: cada promedio se identifica con su periodo y no se calcula hasta tener todas sus notas finales.
"""
import re

from apps.catalog.models import CurriculumCourse

from .import_services import is_prep, normalize
from .models import CourseEnrollment, EnrollmentStatus

ACCREDITED = (EnrollmentStatus.PASSED, EnrollmentStatus.TRANSFERRED, EnrollmentStatus.PROFICIENCY)
# Materias que no necesitan nota final para cerrar el promedio del periodo.
NO_GRADE_NEEDED = (EnrollmentStatus.WITHDRAWN, EnrollmentStatus.TRANSFERRED, EnrollmentStatus.PROFICIENCY)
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


def final_grade(enrollment):
    grade = getattr(enrollment, 'grade', None)
    return None if grade is None else grade.final_grade


def weighted_average(enrollments):
    """Promedio ponderado por créditos de las materias con nota final (las retiradas no cuentan)."""
    graded = [(final_grade(e), e.curriculum_course.course.credits) for e in enrollments
              if e.status != EnrollmentStatus.WITHDRAWN and final_grade(e) is not None]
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
    for semester in semesters:
        names = []
        for enrollment in semester['inscripciones']:
            if enrollment.academic_period.name not in names:
                names.append(enrollment.academic_period.name)
        semester['nombres'] = names
    return semesters


def semester_average(enrollments):
    """PB-19: el promedio oficial del periodo solo se calcula cuando todas sus materias tienen nota final."""
    missing = sum(1 for e in enrollments if e.status not in NO_GRADE_NEEDED and final_grade(e) is None)
    average = weighted_average(enrollments)
    if missing:
        average['promedio'] = None
    return {**average, 'pendientes': missing}


def latest_attempts(enrollments):
    """Último intento de cada materia curricular, sin alterar el cálculo de PB-10/PB-19."""
    latest = {}
    for enrollment in enrollments:
        previous = latest.get(enrollment.curriculum_course_id)
        if previous is None or enrollment.attempt_number > previous.attempt_number:
            latest[enrollment.curriculum_course_id] = enrollment
    return latest


def official_progress(curriculum_id, enrollments):
    """PB-18: una acreditación por materia curricular, incluso en el semestre en curso."""
    catalog = CurriculumCourse.objects.filter(semester__curriculum_id=curriculum_id).values_list(
        'course_id', 'course__name')
    required = {course_id for course_id, name in catalog if not is_prep(name)}
    accredited = set()
    by_period = {}
    for enrollment in enrollments:
        course_id = enrollment.curriculum_course.course_id
        name = normalize(enrollment.academic_period.name)
        if course_id not in required or is_prep(name) or any(word in name for word in INTENSIVE):
            continue
        passed = enrollment.status in ACCREDITED
        if passed:
            accredited.add(course_id)
        # Una acreditación sin período regular identificable cuenta solo en el resumen.
        match = re.fullmatch(r'(\d{4})\s*-\s*(I|II|1|2)', period_label(name))
        if match:
            year, term = match.groups()
            label = f"{year}-{'I' if term in ('I', '1') else 'II'}"
            period_courses = by_period.setdefault(label, set())
            if passed:
                period_courses.add(course_id)

    points = []
    dated = set()
    for period, courses in sorted(by_period.items()):
        dated.update(courses)
        points.append({'periodo': period, 'acreditadas_acumuladas': len(dated)})
    total, count = len(required), len(accredited)
    return {
        'puntos': points, 'total_materias': total, 'acreditadas': count,
        'pendientes_malla': total - count, 'porcentaje': round(100 * count / total, 2) if total else None,
    }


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
            'periodos': group['nombres'],
            **semester_average(items),
            'en_curso': any(e.status == EnrollmentStatus.TAKEN for e in items),
            'aprobadas_acumuladas': len(approved),
        })

    # El semestre actual es el último si todavía tiene materias en curso.
    current = semesters.pop() if semesters and semesters[-1]['en_curso'] else None
    return {
        'semestres': semesters,
        'actual': current,
        'acumulado': weighted_average(latest_attempts(enrollments).values()),
        'progreso': official_progress(student_code.curriculum_id, enrollments),
    }
