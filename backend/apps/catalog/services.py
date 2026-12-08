from django.db.models import Prefetch

from .models import CurriculumCourse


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
