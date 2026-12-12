"""Crea anuncios y fechas de evaluación de prueba para ver "Notificaciones" (PB-12) en la base local.

Requiere haber corrido antes mock/preparar_rendimiento_demo.py (usa las materias en curso del código 00101).

Uso, desde la raíz del proyecto:
  python backend\\manage.py shell -c "exec(open('mock/preparar_notificaciones_demo.py', encoding='utf-8').read())"

Se puede correr varias veces: no duplica nada. Solo para la base local de desarrollo.
"""
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.utils import timezone

from apps.academics.models import CourseEnrollment, EnrollmentStatus
from apps.evaluations.models import AcademicEvent
from apps.notifications.models import Announcement, NotificationType

LA_PAZ = ZoneInfo('America/La_Paz')
hoy = timezone.localdate(timezone=LA_PAZ)
en_curso = list(CourseEnrollment.objects.filter(student_code__code='00101', status=EnrollmentStatus.TAKEN)
                .select_related('academic_period', 'curriculum_course__course').order_by('pk')[:2])
if not en_curso:
    raise SystemExit('Primero corre: mock/preparar_rendimiento_demo.py')

# Para la demo, el periodo en curso debe incluir el día de hoy (si ya terminó, se extiende).
periodo = en_curso[0].academic_period
if periodo.end_date < hoy:
    periodo.end_date = hoy + timedelta(days=30)
    periodo.save(update_fields=['end_date'])

for inscripcion, (parcial, dias) in zip(en_curso, ((2, 1), (3, 6))):
    AcademicEvent.objects.update_or_create(
        enrollment=inscripcion, partial_number=parcial,
        defaults={'event_at': datetime.combine(hoy + timedelta(days=dias), time(12), tzinfo=LA_PAZ)})

materia = en_curso[0].curriculum_course.course
Announcement.objects.get_or_create(title='SKRIMAL en mantenimiento', kind=NotificationType.GENERAL, defaults={
    'message': 'SKRIMAL se encontrará en mantenimiento el domingo de 8:00 a 12:00. El acceso no estará disponible.'})
Announcement.objects.get_or_create(title=f'Cambio de aula en {materia.name}', kind=NotificationType.COURSE,
                                   course=materia, defaults={
    'message': 'Desde la próxima semana las clases serán en el aula 204 del bloque C.'})

print('Notificaciones de prueba listas: 2 recordatorios y 2 anuncios para el código 00101.')
