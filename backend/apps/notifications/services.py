from django.db.models import Q
from django.utils import timezone

from apps.academics.models import CourseEnrollment, EnrollmentStatus

from .models import Announcement, NotificationType


def current_course_ids(student_code):
    """Materias que el código cursa en el período académico vigente."""
    today = timezone.localdate()
    return (CourseEnrollment.objects
            .filter(student_code=student_code, academic_period__start_date__lte=today,
                    academic_period__end_date__gte=today)
            .exclude(status=EnrollmentStatus.WITHDRAWN)
            .values('curriculum_course__course_id'))


def visible_announcements(student_code=None):
    """PB-15: solo anuncios activos y ya publicados; los de materia, solo si el estudiante la cursa."""
    published = Q(is_active=True) & (Q(scheduled_at__isnull=True) | Q(scheduled_at__lte=timezone.now()))
    audience = Q(kind=NotificationType.GENERAL)
    if student_code is not None:
        audience |= Q(kind=NotificationType.COURSE, course_id__in=current_course_ids(student_code))
    return (Announcement.objects.filter(published & audience)
            .select_related('course').order_by('-created_at', '-id'))
