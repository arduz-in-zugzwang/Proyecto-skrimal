"""PB-15: el administrador publica y elimina anuncios; los estudiantes ven solo los activos."""
from datetime import timedelta
from unittest import skipUnless

from django.conf import settings
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from apps.academics.models import AcademicPeriod, CourseEnrollment, EnrollmentStatus
from apps.accounts.models import Role, StudentCode, User
from apps.audit.models import Audit, AuditAction
from apps.catalog.models import AcademicArea, Course, CurriculumCourse, CurriculumSemester
from apps.notifications.models import Announcement, NotificationType

PASSWORD = 'Clave-demo-del-test!'


@skipUnless(settings.JWT_AVAILABLE, 'Requiere Simple JWT y las tablas de blacklist de pruebas.')
class AnnouncementTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_pb_accounts')
        student = User.objects.get(ci='00007001-1A')
        student.set_password(PASSWORD)
        student.save(update_fields=['password'])
        role, _ = Role.objects.get_or_create(name='Administrador')
        cls.admin = User.objects.create_superuser(ci='9000001', full_name='Admin de prueba', role=role,
                                                  password='Clave-admin-del-test!')
        code = StudentCode.objects.get(code='00201')
        area = AcademicArea.objects.create(name='Matemáticas')
        semester = CurriculumSemester.objects.create(curriculum=code.curriculum, number=1)
        cls.taken = Course.objects.create(academic_area=area, code='MAT-101', name='Cálculo I', credits=5)
        cls.other = Course.objects.create(academic_area=area, code='MAT-102', name='Álgebra', credits=5)
        today = timezone.localdate()
        period = AcademicPeriod.objects.create(name='Actual', start_date=today - timedelta(days=30),
                                               end_date=today + timedelta(days=30))
        CourseEnrollment.objects.create(student_code=code, academic_period=period, status=EnrollmentStatus.TAKEN,
                                        curriculum_course=CurriculumCourse.objects.create(course=cls.taken,
                                                                                          semester=semester))

    def setUp(self):
        cache.clear()
        self.client.force_login(self.admin)
        self.student = APIClient()
        login = self.student.post('/api/v1/auth/extension/login/', {'codigo': '00201', 'password': PASSWORD},
                                  format='json')
        self.student.credentials(HTTP_AUTHORIZATION='Bearer ' + login.data['access'])

    def visible(self):
        return [item['titulo'] for item in self.student.get('/api/v1/announcements/').json()]

    def create(self, **data):
        form = {'title': 'Aviso', 'message': 'Texto', 'kind': NotificationType.GENERAL, 'is_active': 'on', **data}
        return self.client.post(reverse('admin:notifications_announcement_add'), form)

    def test_students_see_only_published_announcements_for_them(self):
        self.create(title='Inscripciones abiertas')
        self.create(title='Borrador', is_active='')
        self.create(title='Cálculo: examen movido', kind=NotificationType.COURSE, course=self.taken.pk)
        self.create(title='Álgebra: aula nueva', kind=NotificationType.COURSE, course=self.other.pk)
        self.assertEqual(sorted(self.visible()), ['Cálculo: examen movido', 'Inscripciones abiertas'])

        draft = Announcement.objects.get(title='Borrador')
        self.client.post(reverse('admin:notifications_announcement_changelist'),
                         {'action': 'publish', '_selected_action': [draft.pk]})
        self.assertIn('Borrador', self.visible())
        self.assertEqual(Announcement.objects.get(title='Inscripciones abiertas').sender, self.admin)
        self.assertEqual(Audit.objects.filter(action=AuditAction.CREATED, actor=self.admin).count(), 4)

    def test_deleted_announcement_disappears_and_is_audited(self):
        self.create(title='Se borrará')
        announcement = Announcement.objects.get(title='Se borrará')
        self.client.post(reverse('admin:notifications_announcement_delete', args=[announcement.pk]), {'post': 'yes'})
        self.assertEqual(self.visible(), [])
        audit = Audit.objects.get(action=AuditAction.DELETED)
        self.assertEqual((audit.actor, audit.record_id), (self.admin, announcement.pk))
