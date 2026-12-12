from datetime import datetime, time
from zoneinfo import ZoneInfo

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.audit.models import AuditAction
from apps.audit.services import record_action
from apps.evaluations.models import AcademicEvent
from .models import CourseEnrollment, EnrollmentStatus

LA_PAZ = ZoneInfo('America/La_Paz')
GRADE_FIELDS = ('first_partial_grade', 'second_partial_grade', 'final_exam_grade')


def enrollment_for(code, pk, lock=False):
    query = CourseEnrollment.objects.filter(
        student_code=code, curriculum_course__semester__curriculum_id=code.curriculum_id,
    )
    if lock:
        query = query.select_for_update()
    return query.get(pk=pk)


def event_dates(enrollment):
    grade = getattr(enrollment, 'grade', None)
    today = timezone.localdate(timezone=LA_PAZ)
    period = enrollment.academic_period
    editable = (enrollment.status == EnrollmentStatus.TAKEN and
                getattr(grade, 'final_grade', None) is None and today <= period.end_date)
    events = {event.partial_number: timezone.localtime(event.event_at, LA_PAZ).date()
              for event in enrollment.academic_events.all()}
    return {
        'minimum': max(today, period.start_date), 'maximum': period.end_date,
        'partials': [{'number': index, 'date': events.get(index),
                      'editable': editable and getattr(grade, field, None) is None}
                     for index, field in enumerate(GRADE_FIELDS, 1)],
    }


@transaction.atomic
def save_event_dates(code, pk, dates, actor):
    enrollment = enrollment_for(code, pk, lock=True)
    state = event_dates(enrollment)
    validate_event_dates(state, dates)
    for number, day in dates.items():
        event = AcademicEvent.objects.filter(enrollment=enrollment, partial_number=number).first()
        old = event.event_at if event else None
        if old and timezone.localtime(old, LA_PAZ).date() == day:
            continue
        new = datetime.combine(day, time(12), tzinfo=LA_PAZ)
        if event:
            event.event_at = new
            event.save(update_fields=['event_at'])
        else:
            event = AcademicEvent.objects.create(enrollment=enrollment, partial_number=number, event_at=new)
        record_action(actor, event, AuditAction.MODIFIED if old else AuditAction.CREATED,
                      source='web', changes={'fecha_evento': (old, new)})
    return event_dates(enrollment)


def validate_event_dates(state, dates):
    current = {item['number']: item for item in state['partials']}
    for number, day in dates.items():
        if not current[number]['editable']:
            raise ValidationError('Solo puedes programar parciales pendientes de una materia en curso.')
        if not state['minimum'] <= day <= state['maximum']:
            raise ValidationError('La fecha debe ser desde hoy y estar dentro del período académico (America/La_Paz).')
    combined = {number: dates.get(number, item['date']) for number, item in current.items()}
    ordered = [day for _, day in sorted(combined.items()) if day is not None]
    if any(first >= second for first, second in zip(ordered, ordered[1:])):
        raise ValidationError('Las fechas deben respetar el orden de los parciales, en días diferentes.')
