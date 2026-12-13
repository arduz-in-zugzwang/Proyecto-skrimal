"""PB-10 y PB-19: promedios por semestre/periodo cursado, semestre actual, acumulado y avance de aprobadas."""
from datetime import date
from unittest import skipUnless

from django.conf import settings
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from apps.academics.models import AcademicPeriod, CourseEnrollment, EnrollmentStatus as Status, Grade
from apps.academics.performance_services import performance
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
        self.assertEqual([(s['numero'], s['periodos'], s['promedio'], s['aprobadas_acumuladas'])
                          for s in data['semestres']],
                         [(1, ['PRIMERO2025'], 86.0, 2), (2, ['SEGUNDO2025', 'VERANO2026'], 55.0, 3)])
        # PB-19: ALG todavía no tiene nota final, así que el promedio del periodo no se calcula.
        self.assertEqual((data['actual']['numero'], data['actual']['periodos'], data['actual']['promedio'],
                          data['actual']['pendientes']), (3, ['PRIMERO2026'], None, 1))
        # Acumulado con el último intento de cada materia: (320 + 540 + 320 + 280) / 18 = 81.11
        self.assertEqual(data['acumulado'], {'promedio': 81.11, 'creditos': 18, 'materias': 4})
        self.assertEqual(data['progreso'], {
            'puntos': [{'periodo': '2025-I', 'acreditadas_acumuladas': 2},
                       {'periodo': '2025-II', 'acreditadas_acumuladas': 2},
                       {'periodo': '2026-I', 'acreditadas_acumuladas': 3}],
            'total_materias': 5, 'acreditadas': 3, 'pendientes_malla': 2, 'porcentaje': 60,
        })

    def test_period_waits_for_all_final_grades_and_cannot_be_edited(self):
        self.enroll('MAT', self.first, Status.PASSED, 80)
        self.enroll('ING', self.first, Status.FAILED)               # sin nota final todavía
        self.enroll('FIS', self.first, Status.WITHDRAWN)            # retirada: no se espera nota
        self.enroll('PRO', self.second, Status.PASSED, 90)
        first, second = self.client.get(URL).json()['semestres']
        self.assertEqual((first['periodos'], first['promedio'], first['pendientes']), (['PRIMERO2025'], None, 1))
        self.assertEqual((second['promedio'], second['pendientes']), (90.0, 0))

        Grade.objects.filter(enrollment__curriculum_course=self.courses['ING']).update(final_grade=50)
        first = self.client.get(URL).json()['semestres'][0]          # al sincronizar la nota, ya se calcula
        self.assertEqual((first['promedio'], first['pendientes']), (62.0, 0))

        for method in ('post', 'put', 'patch', 'delete'):            # los promedios oficiales son de solo lectura
            self.assertEqual(getattr(self.client, method)(URL, {'promedio': 100}, format='json').status_code, 405)

    def test_only_the_active_code_and_requires_login(self):
        other = StudentCode.objects.get(code='00101')
        self.enroll('MAT', self.first, Status.PASSED, 100, code=other)
        second_code = StudentCode.objects.get(code='00202')
        self.enroll('ING', self.first, Status.TRANSFERRED, code=second_code)
        foreign_node = CurriculumCourse.objects.create(course=self.courses['MAT'].course,
            semester=CurriculumSemester.objects.create(curriculum=second_code.curriculum, number=1))
        CourseEnrollment.objects.create(student_code=self.code, curriculum_course=foreign_node,
                                        academic_period=self.second, status=Status.PROFICIENCY)
        response = self.client.get(URL)
        self.assertEqual(response.json(), {
            'semestres': [], 'actual': None, 'acumulado': {'promedio': None, 'creditos': 0, 'materias': 0},
            'progreso': {'puntos': [], 'total_materias': 5, 'acreditadas': 0, 'pendientes_malla': 5, 'porcentaje': 0},
        })
        self.assertEqual(response['Cache-Control'], 'no-store')
        self.assertEqual(APIClient().get(URL).status_code, 401)

    def test_unique_courses_aliases_and_official_status(self):
        math = self.courses['MAT']
        math.course.credits = 0
        math.course.save(update_fields=['credits'])
        duplicate = CurriculumCourse.objects.create(course=math.course, semester=CurriculumSemester.objects.create(
            curriculum=self.code.curriculum, number=2))
        self.enroll('MAT', self.first, Status.TRANSFERRED)
        self.enroll('MAT', self.third, Status.FAILED, 30, attempt=2)
        alias = AcademicPeriod.objects.create(name='2026-1', start_date=self.third.start_date, end_date=self.third.end_date)
        CourseEnrollment.objects.create(student_code=self.code, curriculum_course=duplicate,
                                        academic_period=alias, status=Status.PASSED)
        self.enroll('ING', alias, Status.PROFICIENCY)
        self.enroll('FIS', self.third, Status.TAKEN)
        Grade.objects.filter(enrollment__curriculum_course=self.courses['FIS']).update(first_partial_grade=90)
        with self.assertNumQueries(2):
            progress = performance(self.code)['progreso']
        self.assertEqual(progress, {
            'puntos': [{'periodo': '2025-I', 'acreditadas_acumuladas': 1},
                       {'periodo': '2026-I', 'acreditadas_acumuladas': 2}],
            'total_materias': 5, 'acreditadas': 2, 'pendientes_malla': 3, 'porcentaje': 40,
        })

    def test_excluded_periods_and_preparatory_courses(self):
        prep = self.courses['ALG'].course
        prep.name = '  Prepa matemáticas'
        prep.save(update_fields=['name'])
        self.enroll('ALG', self.third, Status.PASSED, 70)
        self.enroll('MAT', self.summer, Status.PASSED, 60)
        for name, course in [('2025-Invierno', 'ING'), ('Preparatorio', 'FIS')]:
            period = AcademicPeriod.objects.create(name=name, start_date=self.first.start_date, end_date=self.first.end_date)
            self.enroll(course, period, Status.TRANSFERRED)
        self.assertEqual(performance(self.code)['progreso'], {
            'puntos': [], 'total_materias': 4, 'acreditadas': 0, 'pendientes_malla': 4, 'porcentaje': 0,
        })

    def test_undated_accreditation_and_later_failure(self):
        unknown = AcademicPeriod.objects.create(name='Gestión histórica', start_date=self.first.start_date,
                                               end_date=self.first.end_date)
        self.enroll('MAT', unknown, Status.PROFICIENCY)
        self.enroll('MAT', self.second, Status.FAILED, 40, attempt=2)
        self.enroll('ING', self.first, Status.PASSED, 75)
        self.enroll('ING', self.second, Status.FAILED, 35, attempt=2)
        self.assertEqual(performance(self.code)['progreso'], {
            'puntos': [{'periodo': '2025-I', 'acreditadas_acumuladas': 1},
                       {'periodo': '2025-II', 'acreditadas_acumuladas': 1}],
            'total_materias': 5, 'acreditadas': 2, 'pendientes_malla': 3, 'porcentaje': 40,
        })

    def test_empty_curriculum_has_no_percentage(self):
        other = StudentCode.objects.get(code='00202')
        self.assertEqual(performance(other)['progreso'], {
            'puntos': [], 'total_materias': 0, 'acreditadas': 0, 'pendientes_malla': 0, 'porcentaje': None,
        })
