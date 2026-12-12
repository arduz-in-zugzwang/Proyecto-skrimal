from zoneinfo import ZoneInfo

from django.db.models import Q
from django.utils import timezone

from apps.academics.models import CourseEnrollment, EnrollmentStatus
from apps.evaluations.models import AcademicEvent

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


LA_PAZ = ZoneInfo('America/La_Paz')


def upcoming_reminders(student_code):
    """PB-12: recordatorios de las fechas de evaluación registradas, solo de materias en curso y desde hoy."""
    today = timezone.localdate(timezone=LA_PAZ)
    return (AcademicEvent.objects
            .filter(enrollment__student_code=student_code,
                    enrollment__curriculum_course__semester__curriculum_id=student_code.curriculum_id,
                    enrollment__status=EnrollmentStatus.TAKEN,
                    event_at__date__gte=today)
            .select_related('enrollment__curriculum_course__course')
            .order_by('event_at', 'pk'))


def student_notifications(student_code):
    """PB-12: recordatorios (el más cercano primero) y después anuncios (el más nuevo primero)."""
    today = timezone.localdate(timezone=LA_PAZ)
    reminders = [{
        'id': f'recordatorio-{event.pk}',
        'tipo': NotificationType.EXAM,
        'titulo': f'Parcial {event.partial_number} de {event.enrollment.curriculum_course.course.name}',
        'mensaje': '',
        'materia': event.enrollment.curriculum_course.course.name,
        'fecha': timezone.localtime(event.event_at, LA_PAZ).date().isoformat(),
        'dias': (timezone.localtime(event.event_at, LA_PAZ).date() - today).days,
    } for event in upcoming_reminders(student_code)]
    announcements = [{
        'id': f'anuncio-{item.pk}',
        'tipo': item.kind,
        'titulo': item.title,
        'mensaje': item.message,
        'materia': item.course.name if item.course else None,
        'fecha': timezone.localtime(item.scheduled_at or item.created_at, LA_PAZ).date().isoformat(),
        'dias': None,
    } for item in visible_announcements(student_code)]
    return reminders + announcements
