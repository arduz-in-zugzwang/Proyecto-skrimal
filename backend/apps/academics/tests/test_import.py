"""Importación de notas desde la extensión: verifica y guarda en las tablas de academics."""
from datetime import date
from unittest import skipUnless

from django.conf import settings
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from apps.academics.models import AcademicPeriod, CourseEnrollment, EnrollmentStatus, Grade
from apps.accounts.models import StudentCode, User
from apps.audit.models import Audit, AuditAction
from apps.catalog.models import AcademicArea, Course, CurriculumCourse, CurriculumSemester

PASSWORD = 'Clave-demo-del-test!'
NAME = 'Andrea Trujillo Antezana'


def subject(name, final, n1p=80, f1p=0):
    return {'nombre': name, 'n1p': n1p, 'n2p': 85, 'n3p': None, 'npf': 90, 'nfinal': final,
            'f1p': f1p, 'f2p': 0, 'f3p': None, 'fpf': 0}


TERMS = [
    {'gestion': 'SEGUNDO2026', 'materias': [subject('MÉTODOS NUMÉRICOS', 93, f1p=1),
                                           subject('ALGORÍTMICA II', None)]},
    {'gestion': 'PRIMERO2026', 'materias': [subject('ALGORÍTMICA I', 69), subject('FÍSICA II', 45)]},
    {'gestion': 'VERANO2025', 'materias': [subject('PREPA 2 - FÍSICA', None)]},
]


@skipUnless(settings.JWT_AVAILABLE, 'Requiere Simple JWT y las tablas de blacklist de pruebas.')
class ImportGradesTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_pb_accounts')
        user = User.objects.get(ci='00007001-1A')
        user.full_name = NAME
        user.set_password(PASSWORD)
        user.save()
        area = AcademicArea.objects.create(name='General')
        plans = [('00201', ['Algorítmica I', 'Física II', 'Métodos Numéricos', 'Algorítmica II']),
                 ('00202', ['Física II', 'Procesos Industriales'])]
        for code, names in plans:
            semester = CurriculumSemester.objects.create(curriculum=StudentCode.objects.get(code=code).curriculum,
                                                         number=1)
            for name in names:
                course, _ = Course.objects.get_or_create(name=name, defaults={
                    'code': f'C{Course.objects.count()}', 'credits': 5, 'academic_area': area})
                CurriculumCourse.objects.create(course=course, semester=semester)

    def setUp(self):
        cache.clear()
        self.api = APIClient()
        login = self.api.post('/api/v1/auth/extension/login/', {'codigo': '00201', 'password': PASSWORD},
                              format='json')
        self.api.credentials(HTTP_AUTHORIZATION='Bearer ' + login.data['access'])

    def send(self, code='00201', page_name=NAME):
        return self.api.post('/api/v1/academic-records/import/', {
            'codigo_estudiante': code, 'estudiante_en_pagina': page_name, 'gestiones': TERMS}, format='json')

    def test_saves_grades_absences_and_status_without_duplicating(self):
        check = self.api.post('/api/v1/academic-records/import/verify/',
                              {'estudiante_en_pagina': NAME, 'gestiones': TERMS}, format='json').json()
        self.assertEqual((check['sugerida'], check['ignoradas']), ('00201', ['PREPA 2 - FÍSICA']))

        # Si el período ya existe (seed_academic_data), se usan sus fechas, no unas por defecto.
        seeded = AcademicPeriod.objects.create(name='PRIMERO2026', start_date=date(2026, 2, 2), end_date=date(2026, 6, 30))
        self.assertEqual(self.send().json()['importadas'], 4)
        self.send()  # importar otra vez actualiza, no duplica
        self.assertEqual(CourseEnrollment.objects.count(), 4)
        self.assertEqual(set(AcademicPeriod.objects.values_list('name', flat=True)), {'PRIMERO2026', 'SEGUNDO2026'})
        self.assertEqual(AcademicPeriod.objects.get(pk=seeded.pk).end_date, date(2026, 6, 30))
        self.assertTrue(CourseEnrollment.objects.filter(academic_period=seeded).exists())
        status = dict(CourseEnrollment.objects.values_list('curriculum_course__course__name', 'status'))
        self.assertEqual(status, {'Métodos Numéricos': EnrollmentStatus.PASSED, 'Algorítmica II': EnrollmentStatus.TAKEN,
                                  'Algorítmica I': EnrollmentStatus.PASSED, 'Física II': EnrollmentStatus.FAILED})
        grade = Grade.objects.get(enrollment__curriculum_course__course__name='Métodos Numéricos')
        self.assertEqual((grade.first_partial_grade, grade.final_exam_grade, grade.final_grade,
                          grade.first_partial_absences), (80, 90, 93, 1))
        self.assertEqual(Audit.objects.filter(action=AuditAction.SYNCED, source='extension').count(), 2)

    def test_rejects_other_person_other_career_foreign_code_and_no_login(self):
        self.assertEqual(self.send(page_name='Juan Pérez Rojas').status_code, 409)
        self.assertEqual(self.send(code='00202').status_code, 409)
        self.assertEqual(self.send(code='00101').status_code, 403)
        self.assertEqual(APIClient().post('/api/v1/academic-records/import/', {}, format='json').status_code, 401)
        self.assertFalse(CourseEnrollment.objects.exists())

    def test_reads_only_active_grades_and_returns_import_updates(self):
        url = '/api/v1/academic-records/grades/active/'
        self.assertEqual(APIClient().get(url).status_code, 401)
        self.assertEqual(self.api.get(url).json(), {})

        self.assertEqual(self.send().status_code, 200)
        course = CurriculumCourse.objects.get(course__name='Algorítmica I')
        response = self.api.get(url)
        self.assertEqual(response['Cache-Control'], 'no-store')
        self.assertEqual(response.json()[str(course.pk)]['nota_final'], 69)
        self.assertTrue(response.json()[str(course.pk)]['acreditada'])

        # El cliente no puede escoger el dueño de las notas mediante parámetros.
        self.assertEqual(self.api.get(url, {'codigo': '00202'}).json(), response.json())
        other = APIClient()
        login = other.post('/api/v1/auth/extension/login/', {
            'codigo': '00202', 'password': PASSWORD,
        }, format='json')
        other.credentials(HTTP_AUTHORIZATION='Bearer ' + login.data['access'])
        self.assertEqual(other.get(url).json(), {})

        terms = [{'gestion': 'SEGUNDO2026', 'materias': [subject('ALGORÍTMICA I', 86, n1p=0)]}]
        updated = self.api.post('/api/v1/academic-records/import/', {
            'codigo_estudiante': '00201', 'estudiante_en_pagina': NAME, 'gestiones': terms,
        }, format='json')
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(CourseEnrollment.objects.filter(curriculum_course=course).count(), 2)
        self.assertEqual(self.api.get(url).json()[str(course.pk)], {
            'primer_parcial': 0, 'segundo_parcial': 85, 'examen_final': 90, 'nota_final': 86, 'acreditada': True,
            'convalidada': False,
        })

        course.course_enrollments.filter(attempt_number=2).update(status=EnrollmentStatus.FAILED)
        self.assertTrue(self.api.get(url).json()[str(course.pk)]['acreditada'])
        enrolled = CourseEnrollment.objects.get(curriculum_course__course__name='Algorítmica II')
        Grade.objects.filter(enrollment=enrolled).delete()
        for status in (EnrollmentStatus.TRANSFERRED, EnrollmentStatus.PROFICIENCY):
            enrolled.status = status
            enrolled.save(update_fields=['status'])
            entry = self.api.get(url).json()[str(enrolled.curriculum_course_id)]
            self.assertIsNone(entry['nota_final'])
            self.assertTrue(entry['acreditada'])
