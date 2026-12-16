from secrets import token_urlsafe
from unittest import skipUnless

from django.conf import settings
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import Role, StudentCode, User
from apps.catalog.models import (
    AcademicArea, Career, Course, Curriculum, CurriculumCourse, CurriculumSemester, Prerequisite,
)

from ..models import AcademicPeriod, CourseEnrollment, EnrollmentStatus, Grade
from ..serializers import CourseDetailSerializer
from ..services import get_course_detail


@skipUnless(settings.JWT_AVAILABLE, 'Requiere el contexto JWT académico.')
class CourseDetailTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        role = Role.objects.create(name='Estudiante')
        cls.password = token_urlsafe(24)
        cls.owner = User.objects.create_user('90001', 'Estudiante Demo', role, cls.password)
        peer = User.objects.create_user('90002', 'Otra Estudiante', role)
        plan = Curriculum.objects.create(career=Career.objects.create(name='Carrera A'), name='Plan A')
        other_plan = Curriculum.objects.create(career=Career.objects.create(name='Carrera B'), name='Plan B')
        cls.active = StudentCode.objects.create(code='00101', user=cls.owner, curriculum=plan)
        cls.other_code = StudentCode.objects.create(code='00102', user=cls.owner, curriculum=other_plan)
        cls.peer_code = StudentCode.objects.create(code='00201', user=peer, curriculum=plan)
        semester = CurriculumSemester.objects.create(curriculum=plan, number=2)
        other_semester = CurriculumSemester.objects.create(curriculum=other_plan, number=4)
        area = AcademicArea.objects.create(name='Área demo')

        def node(code, name, credits=4, description=None):
            course = Course.objects.create(academic_area=area, code=code, name=name, credits=credits,
                                           description=description)
            return CurriculumCourse.objects.create(course=course, semester=semester)

        cls.before = node('DEM101', 'Base')
        cls.node = node('DEM102', 'Materia compartida', credits=0, description='Descripción de prueba.')
        cls.after = node('DEM103', 'Aplicación')
        cls.foreign = CurriculumCourse.objects.create(course=cls.node.course, semester=other_semester)
        for predecessor, dependent in ((cls.before, cls.node), (cls.node, cls.after),
                                       (cls.foreign, cls.node), (cls.node, cls.foreign)):
            Prerequisite.objects.create(predecessor=predecessor, curriculum_course=dependent)

        cls.early = AcademicPeriod.objects.create(name='PRIMERO2026', start_date='2026-02-02',
                                                  end_date='2026-06-30')
        cls.late = AcademicPeriod.objects.create(name='SEGUNDO2026', start_date='2026-07-13',
                                                 end_date='2026-12-11')

    def setUp(self):
        cache.clear()
        self.api = APIClient()
        login = self.api.post('/api/v1/auth/login/', {'codigo': self.active.code, 'password': self.password},
                              format='json')
        self.assertEqual(login.status_code, 200)
        self.api.credentials(HTTP_AUTHORIZATION='Bearer ' + login.data['access'])

    def detail(self, node):
        return self.api.get(f'/api/v1/curriculum/active/courses/{node.pk}/')

    def enroll(self, period, number, status, *, code=None, node=None):
        return CourseEnrollment.objects.create(student_code=code or self.active, curriculum_course=node or self.node,
                                               academic_period=period, attempt_number=number, status=status)

    def test_card_id_opens_catalog_detail_without_history(self):
        board = self.api.get('/api/v1/curriculum/active/').json()
        card = next(card for card in board['semestres'][0]['materias'] if card['codigo'] == 'DEM102')
        self.assertIsNone(card['estado_resumen'])
        response = self.api.get(f"/api/v1/curriculum/active/courses/{card['id']}/")
        self.assertEqual(response.status_code, 200)
        self.assertIn('no-store', response['Cache-Control'])
        self.assertEqual(response.json(), {
            'id': card['id'], 'materia_id': card['materia_id'], 'codigo': 'DEM102',
            'nombre': 'Materia compartida', 'descripcion': 'Descripción de prueba.',
            'semestre_original': 2, 'creditos': 0,
            'prerrequisitos': [{'id': self.before.pk, 'codigo': 'DEM101', 'nombre': 'Base'}],
            'sucesoras': [{'id': self.after.pk, 'codigo': 'DEM103', 'nombre': 'Aplicación'}],
            'estado_resumen': None, 'intentos': [],
        })
        base = self.detail(self.before).json()
        self.assertIsNone(base['descripcion'])
        self.assertEqual(base['prerrequisitos'], [])
        self.assertEqual(self.detail(self.after).json()['sucesoras'], [])

    def test_recorded_status_all_grade_fields_zero_null_and_missing_grade(self):
        latest = self.enroll(self.late, 1, EnrollmentStatus.TAKEN)
        Grade.objects.create(enrollment=latest, first_partial_grade=0, second_partial_grade=None,
                             final_exam_grade=76, final_grade=62, first_partial_absences=0,
                             second_partial_absences=2, final_exam_absences=None)
        older = self.enroll(self.early, 2, EnrollmentStatus.WITHDRAWN)
        data = self.detail(self.node).json()
        self.assertEqual(data['estado_resumen'], {
            'valor': 'cursado', 'origen': 'ultimo_intento_cronologico', 'inscripcion_id': latest.pk,
        })
        self.assertEqual(data['intentos'], [
            {'id': latest.pk, 'numero': 1, 'estado_registrado': 'cursado',
             'periodo': {'id': self.late.pk, 'nombre': 'SEGUNDO2026', 'inicio': '2026-07-13', 'fin': '2026-12-11'},
             'calificacion': {'notas': {'parcial_1': 0, 'parcial_2': None, 'examen_final': 76, 'final': 62},
                              'faltas': {'parcial_1': 0, 'parcial_2': 2, 'examen_final': None, 'total': 2}}},
            {'id': older.pk, 'numero': 2, 'estado_registrado': 'retirado',
             'periodo': {'id': self.early.pk, 'nombre': 'PRIMERO2026', 'inicio': '2026-02-02', 'fin': '2026-06-30'},
             'calificacion': None},
        ])
        Grade.objects.create(enrollment=older)
        empty_grade = self.detail(self.node).json()['intentos'][1]['calificacion']
        self.assertTrue(all(value is None for fields in empty_grade.values() for value in fields.values()))
        self.assertIsNone(empty_grade['faltas']['total'])

    def test_absence_totals_are_independent_for_each_attempt(self):
        older = self.enroll(self.early, 1, EnrollmentStatus.FAILED)
        latest = self.enroll(self.late, 2, EnrollmentStatus.TAKEN)
        Grade.objects.create(enrollment=older, first_partial_absences=2, second_partial_absences=1,
                             final_exam_absences=3)
        Grade.objects.create(enrollment=latest, first_partial_absences=0, second_partial_absences=0,
                             final_exam_absences=0)

        response = self.detail(self.node)
        self.assertEqual(response.status_code, 200)
        by_attempt = {item['id']: item['calificacion']['faltas'] for item in response.json()['intentos']}
        self.assertEqual(by_attempt, {
            older.pk: {'parcial_1': 2, 'parcial_2': 1, 'examen_final': 3, 'total': 6},
            latest.pk: {'parcial_1': 0, 'parcial_2': 0, 'examen_final': 0, 'total': 0},
        })

    def test_period_aliases_and_deterministic_date_ties(self):
        def period(name, end):
            return AcademicPeriod.objects.create(name=name, start_date='2026-07-13', end_date=end)

        alias = self.enroll(period('2026-II', '2026-12-11'), 3, EnrollmentStatus.FAILED)
        canonical = self.enroll(self.late, 1, EnrollmentStatus.PROFICIENCY)
        shorter = self.enroll(period('Período demo', '2026-12-01'), 2, EnrollmentStatus.PASSED)
        with self.assertNumQueries(4):
            data = CourseDetailSerializer(get_course_detail(self.active, self.node.pk)).data
        self.assertEqual([row['id'] for row in data['intentos']], [canonical.pk, alias.pk, shorter.pk])
        self.assertEqual([row['periodo']['nombre'] for row in data['intentos']],
                         ['SEGUNDO2026', '2026-II', 'Período demo'])
        self.assertEqual(data['estado_resumen']['valor'], 'suficiencia')

    def test_scopes_history_to_active_code_and_selected_node(self):
        self.enroll(self.late, 1, EnrollmentStatus.FAILED, code=self.peer_code)
        parallel_code = StudentCode.objects.create(code='00103', user=self.owner, curriculum=self.active.curriculum)
        self.enroll(self.late, 1, EnrollmentStatus.PASSED, code=parallel_code)
        self.enroll(self.late, 1, EnrollmentStatus.PASSED, node=self.after)
        personal = self.enroll(self.early, 1, EnrollmentStatus.TRANSFERRED)
        other = self.enroll(self.late, 1, EnrollmentStatus.PASSED, code=self.other_code, node=self.foreign)
        data = self.detail(self.node).json()
        self.assertEqual([row['id'] for row in data['intentos']], [personal.pk])
        self.assertEqual(data['estado_resumen']['valor'], 'convalidado')
        hidden = self.detail(self.foreign)
        missing = self.api.get('/api/v1/curriculum/active/courses/999999/')
        self.assertEqual((hidden.status_code, missing.status_code), (404, 404))
        self.assertEqual(hidden.json(), missing.json())

        switched = self.api.post('/api/v1/auth/active-code/', {'codigo': self.other_code.code}, format='json')
        self.assertEqual(switched.status_code, 200)
        self.assertEqual(self.detail(self.node).status_code, 401)
        self.api.credentials(HTTP_AUTHORIZATION='Bearer ' + switched.data['access'])
        self.assertEqual(self.detail(self.node).status_code, 404)
        new_data = self.detail(self.foreign).json()
        self.assertEqual((new_data['semestre_original'], new_data['creditos']), (4, 0))
        self.assertEqual([row['id'] for row in new_data['intentos']], [other.pk])

    def test_curriculum_cards_expose_latest_status_for_approved_only_marking(self):
        earlier = self.enroll(self.early, 1, EnrollmentStatus.PASSED)
        latest = self.enroll(self.late, 2, EnrollmentStatus.FAILED)

        def course_status(path):
            board = self.api.get(path).json()
            card = next(card for semester in board['semestres'] for card in semester['materias']
                        if card['id'] == self.node.pk)
            return card['estado_resumen']

        self.assertEqual(course_status('/api/v1/curriculum/active/')['valor'], 'reprobado')
        self.assertEqual(course_status('/api/v1/curriculum/active/?personal=1')['valor'], 'reprobado')
        latest.status = EnrollmentStatus.PASSED
        latest.save(update_fields=['status'])
        status = course_status('/api/v1/curriculum/active/')['valor']
        self.assertEqual(status, 'aprobado')
        self.assertNotEqual(earlier.pk, latest.pk)

    def test_requires_live_session_and_eligible_context(self):
        path = f'/api/v1/curriculum/active/courses/{self.node.pk}/'
        self.assertEqual(APIClient().get(path).status_code, 401)
        self.assertEqual(self.api.post(path, {}, format='json').status_code, 405)
        for entity in (self.active, self.owner, self.active.curriculum.career):
            with self.subTest(entity=entity._meta.label):
                entity.is_active = False
                entity.save(update_fields=['is_active'])
                self.assertEqual(self.api.get(path).status_code, 401)
                entity.is_active = True
                entity.save(update_fields=['is_active'])
