"""PB-25: pruebas de los datos de solo lectura para el resumen de Inicio."""
from datetime import datetime, time, timedelta
from secrets import token_urlsafe
from zoneinfo import ZoneInfo

from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.academics.models import AcademicPeriod, CourseEnrollment, EnrollmentStatus as Status, Grade
from apps.accounts.models import StudentCode, User
from apps.catalog.models import (
    AcademicArea, Career, Course, Curriculum, CurriculumCourse, CurriculumSemester,
)
from apps.evaluations.models import AcademicEvent
from apps.forum.models import ForumPost, PostVersion
from apps.home.services import (
    completed_average,
    current_academic_context,
    degree_progress,
    recent_posts_for_current_courses,
    reminders_for_tomorrow,
    upcoming_evaluations,
)

LA_PAZ = ZoneInfo('America/La_Paz')


class HomeServicesTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_pb_accounts')
        cls.author = User.objects.get(ci='00007001-1A')
        cls.code = StudentCode.objects.get(code='00201')
        cls.other = StudentCode.objects.get(code='00101')
        area = AcademicArea.objects.create(name='Área PB-25')
        semester = CurriculumSemester.objects.create(curriculum=cls.code.curriculum, number=1)
        cls.courses = {}
        for name, code, credits in (('MAT', 'PB25-MAT', 4), ('ING', 'PB25-ING', 6),
                                    ('FIS', 'PB25-FIS', 4), ('PRO', 'PB25-PRO', 4),
                                    ('ALG', 'PB25-ALG', 4)):
            course = Course.objects.create(academic_area=area, code=code, name=name, credits=credits)
            cls.courses[name] = CurriculumCourse.objects.create(course=course, semester=semester)
        foreign_curriculum = Curriculum.objects.create(
            career=Career.objects.create(name='Carrera PB-25'),
            name='Malla PB-25',
        )
        cls.foreign_semester = CurriculumSemester.objects.create(curriculum=foreign_curriculum, number=1)

    def period(self, name, start, end):
        today = timezone.localdate(timezone=LA_PAZ)
        return AcademicPeriod.objects.create(
            name=name,
            start_date=today + timedelta(days=start),
            end_date=today + timedelta(days=end),
        )

    def enroll(self, course, period, status, final=None, attempt=1, code=None):
        enrollment = CourseEnrollment.objects.create(
            student_code=code or self.code,
            curriculum_course=self.courses[course],
            academic_period=period,
            attempt_number=attempt,
            status=status,
        )
        Grade.objects.create(enrollment=enrollment, final_grade=final)
        return enrollment

    def event(self, enrollment, number, days):
        today = timezone.localdate(timezone=LA_PAZ)
        return AcademicEvent.objects.create(
            enrollment=enrollment,
            partial_number=number,
            event_at=datetime.combine(today + timedelta(days=days), time(12), tzinfo=LA_PAZ),
        )

    def post(self, course, title, minutes_ago):
        post = ForumPost.objects.create(author=self.author, course=course)
        ForumPost.objects.filter(pk=post.pk).update(published_at=timezone.now() - timedelta(minutes=minutes_ago))
        PostVersion.objects.create(
            post=post, title=title, content=f'Contenido completo de «{title}».',
            action_user=self.author,
        )
        return post

    def test_current_context_uses_calendar_and_only_taken_courses(self):
        active = self.period('PB25-ACTIVO', -10, 10)
        past = self.period('PB25-PASADO', -100, -50)
        future = self.period('PB25-FUTURO', 30, 60)
        self.enroll('MAT', active, Status.TAKEN)
        self.enroll('ING', active, Status.PASSED, 90)
        self.enroll('FIS', past, Status.TAKEN)
        self.enroll('PRO', future, Status.TAKEN)
        foreign = CurriculumCourse.objects.create(
            course=self.courses['ALG'].course,
            semester=self.foreign_semester,
        )
        CourseEnrollment.objects.create(
            student_code=self.code, curriculum_course=foreign, academic_period=active,
            status=Status.TAKEN,
        )

        data = current_academic_context(self.code)
        self.assertEqual(data['periodo']['nombre'], 'PB25-ACTIVO')
        self.assertEqual(data['periodo']['etiqueta'], 'PB25-ACTIVO')
        self.assertEqual([course['nombre'] for course in data['materias']], ['MAT'])
        self.assertEqual(data['materias'][0]['codigo'], 'PB25-MAT')
        self.assertEqual(data['materias'][0]['creditos'], 4)
        self.assertEqual(data['materias'][0]['area'], {
            'id': self.courses['MAT'].course.academic_area_id, 'nombre': 'Área PB-25',
        })

    def test_current_context_prefers_latest_active_period_with_taken_courses(self):
        older = self.period('PB25-REGULAR', -20, 20)
        newer = self.period('PB25-INTENSIVO', -5, 5)
        self.enroll('MAT', older, Status.TAKEN)
        self.enroll('ING', newer, Status.PASSED, 80)

        data = current_academic_context(self.code)
        self.assertEqual(data['periodo']['nombre'], 'PB25-REGULAR')
        self.assertEqual([course['nombre'] for course in data['materias']], ['MAT'])

    def test_current_context_keeps_active_period_without_taken_courses(self):
        active = self.period('PB25-SIN-CURSOS', -5, 5)
        self.enroll('MAT', active, Status.PASSED, 80)

        data = current_academic_context(self.code)
        self.assertEqual(data['periodo']['nombre'], 'PB25-SIN-CURSOS')
        self.assertEqual(data['materias'], [])

    def test_current_context_without_active_period_is_empty(self):
        past = self.period('PB25-CERRADO', -100, -50)
        self.enroll('MAT', past, Status.TAKEN)

        self.assertEqual(current_academic_context(self.code), {'periodo': None, 'materias': []})

    def test_current_context_deduplicates_the_same_course(self):
        active = self.period('PB25-DUPLICADA', -5, 5)
        duplicate = CurriculumCourse.objects.create(
            course=self.courses['MAT'].course,
            semester=CurriculumSemester.objects.create(curriculum=self.code.curriculum, number=2),
        )
        CourseEnrollment.objects.create(
            student_code=self.code, curriculum_course=self.courses['MAT'],
            academic_period=active, status=Status.TAKEN,
        )
        CourseEnrollment.objects.create(
            student_code=self.code, curriculum_course=duplicate,
            academic_period=active, status=Status.TAKEN,
        )

        subjects = current_academic_context(self.code)['materias']
        self.assertEqual([(item['id'], item['materia_id']) for item in subjects],
                         [(self.courses['MAT'].pk, self.courses['MAT'].course_id)])

    def test_completed_average_excludes_active_period_and_current_retake(self):
        first = self.period('PB25-PRIMERO', -200, -150)
        second = self.period('PB25-SEGUNDO', -100, -50)
        active = self.period('PB25-ACTIVO-PROMEDIO', -10, 10)
        self.enroll('MAT', first, Status.PASSED, 80)
        self.enroll('ING', first, Status.PASSED, 90)
        self.enroll('FIS', second, Status.FAILED, 40)
        self.enroll('PRO', second, Status.PASSED, 70)
        self.enroll('FIS', active, Status.TAKEN, 80, attempt=2)
        self.enroll('ALG', active, Status.PASSED, 100)

        self.assertEqual(completed_average(self.code), {
            'promedio': 72.22, 'creditos': 18, 'materias': 4,
        })

    def test_completed_average_uses_latest_attempt_from_closed_periods(self):
        first = self.period('PB25-INTENTO-1', -200, -150)
        second = self.period('PB25-INTENTO-2', -100, -50)
        self.enroll('MAT', first, Status.PASSED, 80)
        self.enroll('ING', first, Status.PASSED, 90)
        self.enroll('FIS', first, Status.FAILED, 40)
        self.enroll('FIS', second, Status.PASSED, 80, attempt=2)
        self.enroll('PRO', second, Status.PASSED, 70)

        self.assertEqual(completed_average(self.code), {
            'promedio': 81.11, 'creditos': 18, 'materias': 4,
        })

    def test_completed_average_is_empty_without_closed_periods(self):
        active = self.period('PB25-ACTIVO-VACIO', -5, 5)
        self.enroll('MAT', active, Status.PASSED, 100)

        self.assertEqual(completed_average(self.code), {
            'promedio': None, 'creditos': 0, 'materias': 0,
        })

    def test_degree_progress_reuses_official_unique_accreditations(self):
        first = self.period('PRIMERO2025', -200, -150)
        self.enroll('MAT', first, Status.PASSED, 80)
        duplicate = CurriculumCourse.objects.create(
            course=self.courses['MAT'].course,
            semester=CurriculumSemester.objects.create(curriculum=self.code.curriculum, number=2),
        )
        CourseEnrollment.objects.create(
            student_code=self.code, curriculum_course=duplicate, academic_period=first,
            status=Status.TRANSFERRED,
        )
        self.enroll('ING', first, Status.PROFICIENCY)

        self.assertEqual(degree_progress(self.code), {
            'puntos': [{'periodo': '2025-I', 'acreditadas_acumuladas': 2}],
            'total_materias': 5, 'acreditadas': 2, 'pendientes_malla': 3, 'porcentaje': 40,
        })

    def test_upcoming_evaluations_include_today_and_future_in_order(self):
        active = self.period('PB25-EVALUACIONES', -10, 10)
        mat = self.enroll('MAT', active, Status.TAKEN)
        fis = self.enroll('FIS', active, Status.TAKEN)
        ing = self.enroll('ING', active, Status.PASSED, 80)
        self.event(mat, 1, 0)
        self.event(mat, 2, 1)
        self.event(mat, 3, 5)
        self.event(fis, 1, -1)
        self.event(ing, 1, 2)
        other = self.enroll('PRO', active, Status.TAKEN, code=self.other)
        self.event(other, 1, 1)

        self.assertEqual(upcoming_evaluations(self.code), [
            {'id': mat.academic_events.get(partial_number=1).pk, 'materia': 'MAT', 'parcial': 1,
             'fecha': (timezone.localdate(timezone=LA_PAZ)).isoformat(), 'dias': 0},
            {'id': mat.academic_events.get(partial_number=2).pk, 'materia': 'MAT', 'parcial': 2,
             'fecha': (timezone.localdate(timezone=LA_PAZ) + timedelta(days=1)).isoformat(), 'dias': 1},
            {'id': mat.academic_events.get(partial_number=3).pk, 'materia': 'MAT', 'parcial': 3,
             'fecha': (timezone.localdate(timezone=LA_PAZ) + timedelta(days=5)).isoformat(), 'dias': 5},
        ])

    def test_reminders_for_tomorrow_only(self):
        active = self.period('PB25-MANANA', -10, 10)
        mat = self.enroll('MAT', active, Status.TAKEN)
        self.event(mat, 1, 0)
        self.event(mat, 2, 1)
        self.event(mat, 3, 2)

        self.assertEqual([(item['parcial'], item['dias']) for item in reminders_for_tomorrow(self.code)],
                         [(2, 1)])

    def test_recent_posts_filters_current_courses_and_limits(self):
        active = self.period('PB25-FORO', -10, 10)
        self.enroll('MAT', active, Status.TAKEN)
        self.enroll('ING', active, Status.TAKEN)
        self.post(self.courses['MAT'].course, 'MAT antiguo', 5)
        self.post(self.courses['MAT'].course, 'MAT reciente', 1)
        self.post(self.courses['ING'].course, 'ING reciente', 2)
        self.post(self.courses['FIS'].course, 'FIS fuera', 0)

        posts = recent_posts_for_current_courses(self.code)
        self.assertEqual([post.last_title for post in posts], ['MAT reciente', 'ING reciente', 'MAT antiguo'])
        self.assertTrue(all(post.course_id in (self.courses['MAT'].course_id, self.courses['ING'].course_id)
                            for post in posts))

    def test_recent_posts_is_empty_without_current_courses(self):
        self.post(self.courses['MAT'].course, 'Sin período', 0)

        self.assertEqual(recent_posts_for_current_courses(self.code), [])

    def login(self):
        cache.clear()
        password = token_urlsafe()
        user = self.code.user
        user.set_password(password)
        user.save(update_fields=['password'])
        api = APIClient()
        response = api.post('/api/v1/auth/login/', {'codigo': self.code.code, 'password': password}, format='json')
        self.assertEqual(response.status_code, 200)
        api.credentials(HTTP_AUTHORIZATION='Bearer ' + response.data['access'])
        return api

    def test_summary_requires_authentication_and_is_read_only(self):
        url = '/api/v1/home/summary/'
        self.assertEqual(APIClient().get(url).status_code, 401)
        self.assertEqual(self.login().post(url, {}, format='json').status_code, 405)

    def test_summary_contract_scopes_events_posts_and_switches_code(self):
        url = '/api/v1/home/summary/'
        active = self.period('SEGUNDO2026', -10, 10)
        closed = self.period('PRIMERO2026', -100, -50)
        current = self.enroll('MAT', active, Status.TAKEN)
        self.enroll('ING', closed, Status.PASSED, 84)
        previous = self.enroll('ALG', closed, Status.TAKEN)
        self.event(previous, 1, 1)
        self.event(self.enroll('FIS', active, Status.TAKEN, code=self.other), 2, 1)
        for partial, days in enumerate((0, 1, 5), 1):
            self.event(current, partial, days)
        for minutes in range(4):
            self.post(self.courses['MAT'].course, f'Apuntes {minutes}', minutes)
        self.post(self.courses['ING'].course, 'Fuera de mis materias', 0)
        api = self.login()
        response = api.get(url, {'codigo': self.other.code})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'no-store')
        data = response.json()
        self.assertEqual(set(data), {'contexto', 'periodo', 'materias', 'promedio', 'progreso',
                                    'evaluaciones', 'recordatorios', 'publicaciones'})
        self.assertEqual(data['contexto']['codigo'], self.code.code)
        self.assertEqual(data['periodo']['etiqueta'], '2026-II')
        self.assertEqual([item['id'] for item in data['materias']], [current.curriculum_course_id])
        self.assertEqual(data['promedio']['promedio'], 84)
        self.assertEqual(data['progreso']['acreditadas'], 1)
        self.assertEqual([item['dias'] for item in data['evaluaciones']], [0, 1, 5])
        self.assertEqual(data['recordatorios'], [data['evaluaciones'][1]])
        self.assertEqual([post['titulo'] for post in data['publicaciones']], [f'Apuntes {i}' for i in range(3)])
        self.assertEqual(data['publicaciones'][0]['autor'], self.author.full_name)

        switch = api.post('/api/v1/auth/active-code/', {'codigo': '00202'}, format='json')
        self.assertEqual(switch.status_code, 200)
        self.assertEqual(api.get(url).status_code, 401)
        api.credentials(HTTP_AUTHORIZATION='Bearer ' + switch.data['access'])
        empty = api.get(url).json()
        self.assertEqual(empty['contexto']['codigo'], '00202')
        for field in ('materias', 'publicaciones', 'recordatorios', 'evaluaciones'):
            self.assertEqual(empty[field], [])
        self.assertIsNone(empty['promedio']['promedio'])
        self.assertEqual(empty['progreso']['acreditadas'], 0)
