"""PB-12: el estudiante consulta anuncios generales, anuncios de sus materias en curso y recordatorios de evaluaciones."""
from datetime import datetime, time, timedelta
from unittest import skipUnless
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.academics.models import AcademicPeriod, CourseEnrollment, EnrollmentStatus as Status
from apps.accounts.models import StudentCode, User
from apps.catalog.models import AcademicArea, Course, CurriculumCourse, CurriculumSemester
from apps.evaluations.models import AcademicEvent
from apps.notifications.models import Announcement, NotificationType as Kind

PASSWORD = 'Clave-demo-del-test!'
URL = '/api/v1/notifications/'
LA_PAZ = ZoneInfo('America/La_Paz')


@skipUnless(settings.JWT_AVAILABLE, 'Requiere Simple JWT y las tablas de blacklist de pruebas.')
class NotificationTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_pb_accounts')
        user = User.objects.get(ci='00007001-1A')
        user.set_password(PASSWORD)
        user.save(update_fields=['password'])
        cls.code = StudentCode.objects.get(code='00201')
        area = AcademicArea.objects.create(name='Área de prueba')
        semester = CurriculumSemester.objects.create(curriculum=cls.code.curriculum, number=1)
        cls.today = timezone.localdate(timezone=LA_PAZ)
        current = AcademicPeriod.objects.create(name='SEGUNDO2099', start_date=cls.today - timedelta(days=30),
                                                end_date=cls.today + timedelta(days=60))
        past = AcademicPeriod.objects.create(name='PRIMERO2001', start_date=cls.today - timedelta(days=400),
                                             end_date=cls.today - timedelta(days=300))
        cls.courses = {}
        for name, period, status in (('Física I', current, Status.TAKEN), ('Cálculo I', current, Status.PASSED),
                                     ('Química', past, Status.PASSED)):
            course = Course.objects.create(academic_area=area, code=name[:6], name=name, credits=4)
            enrollment = CourseEnrollment.objects.create(
                student_code=cls.code, academic_period=period, status=status,
                curriculum_course=CurriculumCourse.objects.create(course=course, semester=semester))
            cls.courses[name] = (course, enrollment)

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        login = self.client.post('/api/v1/auth/extension/login/', {'codigo': '00201', 'password': PASSWORD},
                                 format='json')
        self.client.credentials(HTTP_AUTHORIZATION='Bearer ' + login.data['access'])

    def event(self, course, number, days):
        return AcademicEvent.objects.create(enrollment=self.courses[course][1], partial_number=number,
                                            event_at=datetime.combine(self.today + timedelta(days=days), time(12),
                                                                      tzinfo=LA_PAZ))

    def test_shows_general_course_announcements_and_upcoming_reminders_of_current_courses(self):
        Announcement.objects.create(title='Mantenimiento', message='SKRIMAL no estará disponible.', kind=Kind.GENERAL)
        Announcement.objects.create(title='Clase suspendida', message='No hay clase el lunes.', kind=Kind.COURSE,
                                    course=self.courses['Física I'][0])
        Announcement.objects.create(title='Aviso de otra materia', message='No es para ti.', kind=Kind.COURSE,
                                    course=self.courses['Química'][0])          # materia de un periodo anterior
        Announcement.objects.create(title='Oculto', message='x', kind=Kind.GENERAL, is_active=False)
        self.event('Física I', 2, 5)
        self.event('Física I', 1, 1)
        self.event('Física I', 3, -1)       # ya pasó
        self.event('Cálculo I', 1, 3)       # materia que ya no se está cursando
        self.event('Química', 1, 2)

        items = self.client.get(URL).json()
        self.assertEqual([(item['tipo'], item['titulo']) for item in items], [
            (Kind.EXAM, 'Parcial 1 de Física I'),
            (Kind.EXAM, 'Parcial 2 de Física I'),
            (Kind.COURSE, 'Clase suspendida'),
            (Kind.GENERAL, 'Mantenimiento'),
        ])
        self.assertEqual((items[0]['dias'], items[0]['fecha'], items[0]['materia']),
                         (1, (self.today + timedelta(days=1)).isoformat(), 'Física I'))
        self.assertEqual((items[2]['mensaje'], items[2]['materia']), ('No hay clase el lunes.', 'Física I'))

    def test_only_the_active_code_and_requires_login(self):
        other = StudentCode.objects.get(code='00101')
        AcademicEvent.objects.create(
            enrollment=CourseEnrollment.objects.create(
                student_code=other, academic_period=self.courses['Física I'][1].academic_period, status=Status.TAKEN,
                curriculum_course=self.courses['Física I'][1].curriculum_course),
            partial_number=1, event_at=datetime.combine(self.today + timedelta(days=2), time(12), tzinfo=LA_PAZ))
        response = self.client.get(URL)
        self.assertEqual(response.json(), [])
        self.assertEqual(response['Cache-Control'], 'no-store')
        self.assertEqual(APIClient().get(URL).status_code, 401)

