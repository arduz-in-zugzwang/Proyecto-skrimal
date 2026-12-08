"""PB-14: el administrador consulta el catálogo, pero no puede modificarlo."""
from django.test import TestCase
from django.urls import reverse

from apps.accounts.models import Role, User
from apps.catalog.models import (
    AcademicArea,
    Career,
    Course,
    Curriculum,
    CurriculumCourse,
    CurriculumSemester,
    Prerequisite,
)


class CatalogReadOnlyAdminTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        role = Role.objects.create(name='Administrador')
        cls.admin = User.objects.create_superuser(ci='9000001', full_name='Admin de prueba', role=role,
                                                  password='Clave-admin-del-test!')
        area = AcademicArea.objects.create(name='Programación')
        cls.career = Career.objects.create(name='Ingeniería de Sistemas')
        cls.curriculum = Curriculum.objects.create(career=cls.career, name='Plan 2024', version=1)
        first = CurriculumSemester.objects.create(curriculum=cls.curriculum, number=1)
        second = CurriculumSemester.objects.create(curriculum=cls.curriculum, number=2)
        prog1 = Course.objects.create(academic_area=area, code='SIS-101', name='Programación I', credits=5)
        prog2 = Course.objects.create(academic_area=area, code='SIS-102', name='Programación II', credits=6)
        cls.item1 = CurriculumCourse.objects.create(course=prog1, semester=first)
        cls.item2 = CurriculumCourse.objects.create(course=prog2, semester=second)
        Prerequisite.objects.create(curriculum_course=cls.item2, predecessor=cls.item1)

    def setUp(self):
        self.client.force_login(self.admin)

    def url(self, model, view, *args):
        return reverse(f'admin:catalog_{model}_{view}', args=args)

    def test_admin_sees_careers_and_curriculum_by_semester(self):
        self.assertContains(self.client.get(self.url('career', 'change', self.career.pk)), 'Plan 2024')
        curriculum = self.client.get(self.url('curriculum', 'change', self.curriculum.pk))
        # Semestre, código, materia, créditos, prerrequisitos y sucesoras.
        self.assertContains(curriculum, '<td>1</td><td>SIS-101</td><td>Programación I</td><td>5</td><td>—</td>'
                                        '<td>SIS-102</td>', html=False)
        self.assertContains(curriculum, '<td>2</td><td>SIS-102</td><td>Programación II</td><td>6</td>'
                                        '<td>SIS-101</td><td>—</td>', html=False)

    def test_catalog_cannot_be_modified_even_by_forcing_requests(self):
        self.assertNotContains(self.client.get(self.url('course', 'changelist')), self.url('course', 'add'))
        requests = [
            self.client.post(self.url('career', 'add'), {'name': 'Nueva'}),
            self.client.post(self.url('career', 'change', self.career.pk), {'name': 'Otra'}),
            self.client.post(self.url('curriculumcourse', 'change', self.item2.pk),
                             {'course': self.item2.course_id, 'semester': self.item1.semester_id}),
            self.client.post(self.url('course', 'delete', self.item1.course_id), {'post': 'yes'}),
        ]
        self.assertEqual([r.status_code for r in requests], [403, 403, 403, 403])
        self.career.refresh_from_db()
        self.item2.refresh_from_db()
        self.assertEqual((self.career.name, self.item2.semester.number, Course.objects.count()),
                         ('Ingeniería de Sistemas', 2, 2))
