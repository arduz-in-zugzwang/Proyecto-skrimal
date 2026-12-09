"""PB-13: el estudiante ve las publicaciones del foro, las filtra por materia y abre una con sus comentarios."""
from datetime import timedelta
from unittest import skipUnless

from django.conf import settings
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import AcademicArea, Course
from apps.forum.models import AuditStatus, CommentVersion, ForumComment, ForumPost, PostVersion

PASSWORD = 'Clave-demo-del-test!'


@skipUnless(settings.JWT_AVAILABLE, 'Requiere Simple JWT y las tablas de blacklist de pruebas.')
class ForumPostTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_pb_accounts')
        cls.ana = User.objects.get(ci='00007001-1A')
        cls.ana.set_password(PASSWORD)
        cls.ana.save(update_fields=['password'])
        cls.beto = User.objects.get(ci='00007003')
        area = AcademicArea.objects.create(name='Ciencia informática')
        cls.algoritmica = Course.objects.create(academic_area=area, code='SIS-210', name='Algorítmica II', credits=5)
        cls.fisica = Course.objects.create(academic_area=area, code='FIS-101', name='Física I', credits=5)

        now = timezone.now()
        cls.old = cls.post(cls.beto, cls.algoritmica, 'Apuntes viejos', now - timedelta(days=3))
        cls.new = cls.post(cls.ana, cls.fisica, 'Ejercicios de física', now - timedelta(days=1))
        cls.newest = cls.post(cls.beto, cls.algoritmica, 'Apuntes para el parcial 2', now)
        deleted = cls.post(cls.ana, cls.algoritmica, 'Publicación borrada', now)
        PostVersion.objects.create(post=deleted, version_number=2, content='x', action_user=cls.ana,
                                   audit_status=AuditStatus.DELETED)

        first = cls.comment(cls.newest, cls.ana, 'Fue un material muy útil, gracias!')
        cls.comment(cls.newest, cls.beto, 'De nada', parent=first)
        gone = cls.comment(cls.newest, cls.ana, 'Comentario borrado')
        CommentVersion.objects.create(comment=gone, version_number=2, content='x', action_user=cls.ana,
                                      audit_status=AuditStatus.DELETED)

    @staticmethod
    def post(author, course, title, when):
        post = ForumPost.objects.create(author=author, course=course)
        ForumPost.objects.filter(pk=post.pk).update(published_at=when)
        PostVersion.objects.create(post=post, title=title, content=f'Contenido completo de «{title}».',
                                   action_user=author)
        return post

    @staticmethod
    def comment(post, author, text, parent=None):
        comment = ForumComment.objects.create(post=post, author=author, parent=parent)
        CommentVersion.objects.create(comment=comment, content=text, action_user=author)
        return comment

    def setUp(self):
        cache.clear()
        self.student = APIClient()
        login = self.student.post('/api/v1/auth/extension/login/', {'codigo': '00201', 'password': PASSWORD},
                                  format='json')
        self.student.credentials(HTTP_AUTHORIZATION='Bearer ' + login.data['access'])

    def titles(self, query=''):
        return [item['titulo'] for item in self.student.get('/api/v1/forum/posts/' + query).json()]

    def test_lists_all_courses_newest_first_and_filters_by_course_name(self):
        self.assertEqual(self.titles(), ['Apuntes para el parcial 2', 'Ejercicios de física', 'Apuntes viejos'])
        self.assertEqual(self.titles('?materia=algoritmica'), ['Apuntes para el parcial 2', 'Apuntes viejos'])
        self.assertEqual(self.titles('?materia=FÍSICA'), ['Ejercicios de física'])
        self.assertEqual(self.titles('?materia=quimica'), [])

        first = self.student.get('/api/v1/forum/posts/').json()[0]
        self.assertEqual(first['contenido'], 'Contenido completo de «Apuntes para el parcial 2».')
        self.assertEqual(first['materia']['nombre'], 'Algorítmica II')
        self.assertEqual(first['autor'], self.beto.full_name)
        self.assertTrue(first['fecha'])

    def test_opens_a_post_with_its_comments_and_requires_login(self):
        post = self.student.get(f'/api/v1/forum/posts/{self.newest.pk}/').json()
        self.assertEqual(post['titulo'], 'Apuntes para el parcial 2')
        self.assertEqual([(c['contenido'], c['responde_a']) for c in post['comentarios']],
                         [('Fue un material muy útil, gracias!', None), ('De nada', self.ana.full_name)])

        deleted = ForumPost.objects.exclude(pk__in=[self.old.pk, self.new.pk, self.newest.pk]).get()
        self.assertEqual(self.student.get(f'/api/v1/forum/posts/{deleted.pk}/').status_code, 404)
        self.assertEqual(APIClient().get('/api/v1/forum/posts/').status_code, 401)
