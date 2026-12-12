"""PB-10: promedios por semestre cursado, semestre actual, acumulado y avance de materias aprobadas."""
from datetime import date
from unittest import skipUnless

from django.conf import settings
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from apps.academics.models import AcademicPeriod, CourseEnrollment, EnrollmentStatus as Status, Grade
from apps.accounts.models import StudentCode, User
from apps.catalog.models import AcademicArea, Course, CurriculumCourse, CurriculumSemester

PASSWORD = 'Clave-demo-del-test!'
URL = '/api/v1/academic-records/performance/active/'


@skipUnless(settings.JWT_AVAILABLE, 'Requiere Simple JWT y las tablas de blacklist de pruebas.')
class PerformanceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_pb_accounts')
        user = User.objects.get(ci='00007001-1A')
        user.set_password(PASSWORD)
        user.save(update_fields=['password'])
        cls.code = StudentCode.objects.get(code='00201')
        area = AcademicArea.objects.create(name='Área de prueba')
        semester = CurriculumSemester.objects.create(curriculum=cls.code.curriculum, number=1)
        cls.courses = {
            name: CurriculumCourse.objects.create(semester=semester, course=Course.objects.create(
                academic_area=area, code=name, name=name, credits=credits))
            for name, credits in (('MAT', 4), ('ING', 6), ('FIS', 4), ('PRO', 4), ('ALG', 4))
        }
        period = lambda name, start, end: AcademicPeriod.objects.create(  # noqa: E731
            name=name, start_date=date.fromisoformat(start), end_date=date.fromisoformat(end))
        cls.first = period('PRIMERO2025', '2025-02-01', '2025-06-30')
        cls.summer = period('VERANO2026', '2026-01-05', '2026-01-30')
        cls.second = period('SEGUNDO2025', '2025-07-15', '2025-12-10')
        cls.third = period('PRIMERO2026', '2026-02-01', '2026-06-30')

    def enroll(self, course, period, status, final=None, attempt=1, code=None):
        enrollment = CourseEnrollment.objects.create(
            student_code=code or self.code, curriculum_course=self.courses[course], academic_period=period,
            attempt_number=attempt, status=status)
        Grade.objects.create(enrollment=enrollment, final_grade=final)

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        login = self.client.post('/api/v1/auth/extension/login/', {'codigo': '00201', 'password': PASSWORD},
                                 format='json')
        self.client.credentials(HTTP_AUTHORIZATION='Bearer ' + login.data['access'])

    def test_averages_by_semester_current_semester_and_cumulative(self):
        self.enroll('MAT', self.first, Status.PASSED, 80)        # 1ro: (80×4 + 90×6) / 10 = 86
        self.enroll('ING', self.first, Status.PASSED, 90)
        self.enroll('FIS', self.second, Status.FAILED, 40)       # 2do: (40×4 + 70×4) / 8 = 55
        self.enroll('PRO', self.summer, Status.PASSED, 70)       # verano: se suma al 2do
        self.enroll('FIS', self.third, Status.PASSED, 80, attempt=2)
        self.enroll('ALG', self.third, Status.TAKEN)             # 3ro sigue en curso

        data = self.client.get(URL).json()
        self.assertEqual([(s['numero'], s['etiqueta'], s['promedio'], s['aprobadas_acumuladas'])
                          for s in data['semestres']],
                         [(1, '2025-I', 86.0, 2), (2, '2025-II', 55.0, 3)])
        self.assertEqual((data['actual']['numero'], data['actual']['etiqueta'], data['actual']['promedio']),
                         (3, '2026-I', 80.0))
        # Acumulado con el último intento de cada materia: (320 + 540 + 320 + 280) / 18 = 81.11
        self.assertEqual(data['acumulado'], {'promedio': 81.11, 'creditos': 18, 'materias': 4})

    def test_only_the_active_code_and_requires_login(self):
        other = StudentCode.objects.get(code='00101')
        self.enroll('MAT', self.first, Status.PASSED, 100, code=other)
        response = self.client.get(URL)
        self.assertEqual(response.json(), {'semestres': [], 'actual': None,
                                           'acumulado': {'promedio': None, 'creditos': 0, 'materias': 0}})
        self.assertEqual(response['Cache-Control'], 'no-store')
        self.assertEqual(APIClient().get(URL).status_code, 401)
