"""Inasistencias: límite de una falta por crédito y alertas informativas en Notificaciones."""
from datetime import date
from unittest import skipUnless

from django.conf import settings
from django.core.cache import cache
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIClient

from apps.academics.absence_rules import EXCEEDED, NEAR, NORMAL, REACHED, absence_limit, absence_status
from apps.academics.models import AcademicPeriod, CourseEnrollment, EnrollmentStatus as Status, Grade
from apps.accounts.models import StudentCode, User
from apps.catalog.models import AcademicArea, Course, CurriculumCourse, CurriculumSemester

PASSWORD = 'Clave-demo-del-test!'


class AbsenceRuleTests(SimpleTestCase):
    def test_one_absence_per_credit_and_alert_levels(self):
        self.assertEqual((absence_limit(4), absence_limit(6), absence_limit(0)), (4, 6, None))
        limit = absence_limit(4)
        self.assertEqual([absence_status(total, limit) for total in (0, 2, 3, 4, 5)],
                         [NORMAL, NORMAL, NEAR, REACHED, EXCEEDED])
        self.assertEqual(absence_status(0, 1), NORMAL)          # con 1 crédito, 0 faltas no es "próximo"
        self.assertIsNone(absence_status(None, 4))              # sin faltas registradas no se evalúa
        self.assertIsNone(absence_status(3, None))              # materia sin créditos: sin límite


@skipUnless(settings.JWT_AVAILABLE, 'Requiere Simple JWT y las tablas de blacklist de pruebas.')
class AbsenceAlertTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_pb_accounts')
        user = User.objects.get(ci='00007001-1A')
        user.set_password(PASSWORD)
        user.save(update_fields=['password'])
        cls.code = StudentCode.objects.get(code='00201')
        area = AcademicArea.objects.create(name='Área de prueba')
        semester = CurriculumSemester.objects.create(curriculum=cls.code.curriculum, number=1)
        period = AcademicPeriod.objects.create(name='SEGUNDO2099', start_date=date(2099, 7, 1),
                                               end_date=date(2099, 12, 31))
        cls.grades = {}
        for name, status, absences in (('Física I', Status.TAKEN, (1, 2, None)),     # 3 de 4: próximo
                                       ('Cálculo I', Status.TAKEN, (2, 2, 0)),      # 4 de 4: alcanzado
                                       ('Química', Status.TAKEN, (3, 2, 1)),        # 6 de 4: superado
                                       ('Álgebra', Status.TAKEN, (1, 1, None)),     # 2 de 4: sin alerta
                                       ('Historia', Status.PASSED, (5, 5, 5))):     # ya no se cursa
            course = Course.objects.create(academic_area=area, code=name[:6], name=name, credits=4)
            enrollment = CourseEnrollment.objects.create(
                student_code=cls.code, academic_period=period, status=status,
                curriculum_course=CurriculumCourse.objects.create(course=course, semester=semester))
            cls.grades[name] = Grade.objects.create(
                enrollment=enrollment, first_partial_grade=70, first_partial_absences=absences[0],
                second_partial_absences=absences[1], final_exam_absences=absences[2])

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        login = self.client.post('/api/v1/auth/extension/login/', {'codigo': '00201', 'password': PASSWORD},
                                 format='json')
        self.client.credentials(HTTP_AUTHORIZATION='Bearer ' + login.data['access'])

    def test_alerts_near_reached_and_exceeded_without_changing_grades_or_status(self):
        before = list(Grade.objects.values().order_by('pk')), list(CourseEnrollment.objects.values().order_by('pk'))
        alerts = [item for item in self.client.get('/api/v1/notifications/').json() if item['tipo'] == 'alerta_faltas']
        self.assertEqual([(item['titulo'], item['mensaje']) for item in alerts], [
            ('Faltas en Física I', 'Llevas 3 de 4 faltas permitidas: te queda 1 antes del límite.'),
            ('Faltas en Cálculo I', 'Llegaste al límite de 4 faltas permitidas (una por crédito). '
                                    'Una falta más lo supera.'),
            ('Faltas en Química', 'Llevas 6 faltas y el límite es 4 (una por crédito). Según el Reglamento '
                                  'Estudiantil, superarlo puede quitarte el derecho a rendir el examen final.'),
        ])
        after = list(Grade.objects.values().order_by('pk')), list(CourseEnrollment.objects.values().order_by('pk'))
        self.assertEqual(before, after)

        # Al sincronizar nuevas faltas, la alerta se actualiza; y otro código no ve estas alertas.
        Grade.objects.filter(pk=self.grades['Álgebra'].pk).update(final_exam_absences=1)
        titles = [item['titulo'] for item in self.client.get('/api/v1/notifications/').json()]
        self.assertIn('Faltas en Álgebra', titles)
        other = User.objects.get(ci='00007001')
        other.set_password(PASSWORD)
        other.save(update_fields=['password'])
        cache.clear()
        client = APIClient()
        login = client.post('/api/v1/auth/extension/login/', {'codigo': '00101', 'password': PASSWORD}, format='json')
        client.credentials(HTTP_AUTHORIZATION='Bearer ' + login.data['access'])
        self.assertEqual(client.get('/api/v1/notifications/').json(), [])
