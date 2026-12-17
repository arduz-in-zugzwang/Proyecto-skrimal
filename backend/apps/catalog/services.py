from django.db.models import Prefetch
from apps.academics.models import CourseEnrollment

from .models import CurriculumCourse, CurriculumSemester, Prerequisite


def get_semesters(curriculum):
    """Obtiene los semestres y sus materias, evitando consultas repetidas."""
    courses = CurriculumCourse.objects.select_related('course__academic_area').order_by('pk')
    return CurriculumSemester.objects.filter(curriculum=curriculum).order_by('number').prefetch_related(
        Prefetch('curriculum_courses', queryset=courses),
    )


def latest_course_statuses(curriculum, student_code):
    """Returns the latest registered state for each course in this student's curriculum."""
    rows = CourseEnrollment.objects.filter(
        student_code=student_code,
        curriculum_course__semester__curriculum=curriculum,
    ).order_by(
        'curriculum_course_id', '-academic_period__start_date', '-academic_period__end_date', '-pk',
    ).values_list('curriculum_course_id', 'status', 'pk')
    statuses = {}
    for course_id, status, enrollment_id in rows:
        statuses.setdefault(course_id, {
            'valor': status,
            'origen': 'ultimo_intento_cronologico',
            'inscripcion_id': enrollment_id,
        })
    return statuses


def course_data(relation, status_summary=None):
    """Convierte una relación materia-malla en los datos de una tarjeta."""
    course = relation.course
    area = course.academic_area
    return {
        'id': relation.pk,
        'materia_id': course.pk,
        'codigo': course.code,
        'nombre': course.name,
        'creditos': course.credits,
        'area': {'id': area.pk, 'nombre': area.name},
        'estado_resumen': status_summary,
    }


def get_prerequisites(curriculum):
    """Obtiene únicamente las conexiones internas de esta malla."""
    prerequisites = Prerequisite.objects.filter(
        curriculum_course__semester__curriculum=curriculum,
        predecessor__semester__curriculum=curriculum,
    ).order_by('pk')
    return [
        {
            'id': item.pk,
            'materia_predecesora_id': item.predecessor_id,
            'materia_dependiente_id': item.curriculum_course_id,
        }
        for item in prerequisites
    ]


def get_curriculum_data(curriculum, student_code=None, status_by_course=None):
    """Construye la respuesta completa para el visualizador de mallas."""
    if status_by_course is None:
        status_by_course = latest_course_statuses(curriculum, student_code) if student_code else {}
    semesters = [
        {
            'id': semester.pk,
            'numero': semester.number,
            'materias': [
                course_data(relation, status_by_course.get(relation.pk))
                for relation in semester.curriculum_courses.all()
            ],
        }
        for semester in get_semesters(curriculum)
    ]
    return {
        'carrera': {'id': curriculum.career_id, 'nombre': curriculum.career.name},
        'malla': {
            'id': curriculum.pk,
            'nombre': curriculum.name,
            'version': curriculum.version,
            'pdf': curriculum.pdf,
        },
        'semestres': semesters,
        'prerrequisitos': get_prerequisites(curriculum),
    }

def describe_curriculum_course(item):
    return {
        'codigo': item.course.code,
        'nombre': item.course.name,
        'creditos': item.course.credits,
        'prerrequisitos': [p.predecessor.course.code for p in item.prerequisites.all()],
        'sucesoras': [d.curriculum_course.course.code for d in item.dependent_courses.all()],
    }


def courses_by_semester(curriculum):
    """Materias de una malla agrupadas por semestre curricular (PB-14)."""
    courses = (CurriculumCourse.objects.select_related('course')
               .prefetch_related('prerequisites__predecessor__course',
                                 'dependent_courses__curriculum_course__course')
               .order_by('course__code'))
    semesters = curriculum.semesters.order_by('number').prefetch_related(
        Prefetch('curriculum_courses', queryset=courses))
    return [(semester.number, [describe_curriculum_course(item) for item in semester.curriculum_courses.all()])
            for semester in semesters]
