"""PB-13: el estudiante ve las publicaciones del foro, las filtra por materia y abre una con sus comentarios."""
from datetime import timedelta
from unittest import skipUnless
from unittest.mock import patch

from django.conf import settings
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User, StudentCode
from apps.catalog.models import AcademicArea, Course, CurriculumSemester, CurriculumCourse
from apps.forum.models import AuditStatus, CommentVersion, ForumComment, ForumPost, PostVersion

PASSWORD = 'Clave-demo-del-test!'


@skipUnless(settings.JWT_AVAILABLE, 'Requiere Simple JWT y las tablas de blacklist de pruebas.')
class ForumPostTests(TestCase):
    def test_comment_creation_and_own_filter(self):
        url = f'/api/v1/forum/posts/{self.newest.pk}/comments/'
        response = self.student.post(url, {'contenido': '  Gracias!  ', 'autor': self.beto.pk}, format='json')
        self.assertEqual(response.status_code, 201)
        comment = ForumComment.objects.get(pk=response.data['id'])
        self.assertEqual((comment.author_id, comment.post_id, comment.parent_id),
                         (self.ana.pk, self.newest.pk, None))
        self.assertEqual(response.data['autor'], self.ana.full_name)
        self.assertTrue(response.data['fecha'])
        version = comment.versions.get()
        self.assertEqual((version.content, version.action_user_id, version.version_number), ('Gracias!', self.ana.pk, 1))
        detail_url = f'/api/v1/forum/posts/{self.newest.pk}/'
        all_items = self.student.get(detail_url).json()['comentarios']
        self.assertEqual(all_items[0]['id'], comment.pk)
        mine = self.student.get(detail_url + '?mis_comentarios=1').json()['comentarios']
        self.assertTrue(all(item['autor'] == self.ana.full_name for item in mine))
        self.assertIn(comment.pk, [item['id'] for item in mine])
        self.assertEqual(len(mine), 2)

    def test_comment_limits_missing_post_and_invalid_parent(self):
        url = f'/api/v1/forum/posts/{self.newest.pk}/comments/'
        count = ForumComment.objects.count()
        for payload in ({}, {'contenido': ' \n\t '}, {'contenido': 'a' * 5001},
                        {'contenido': 'Hola', 'parent': 999999}):
            with self.subTest(payload=str(payload)[:50]):
                self.assertEqual(self.student.post(url, payload, format='json').status_code, 400)
        self.assertEqual(ForumComment.objects.count(), count)
        for text in ('a', 'a' * 5000):
            self.assertEqual(self.student.post(url, {'contenido': text}, format='json').status_code, 201)
        self.assertEqual(APIClient().post(url, {'contenido': 'Hola'}, format='json').status_code, 401)
        self.assertEqual(self.student.post('/api/v1/forum/posts/999999/comments/', {'contenido': 'Hola'}, format='json').status_code, 404)
        deleted = ForumPost.objects.exclude(pk__in=[self.old.pk, self.new.pk, self.newest.pk]).get()
        self.assertEqual(self.student.post(f'/api/v1/forum/posts/{deleted.pk}/comments/', {'contenido': 'Hola'}, format='json').status_code, 404)

    def test_replies_to_comments_and_replies_belong_to_same_post(self):
        parent = ForumComment.objects.filter(post=self.newest, parent__isnull=True).first()
        url = f'/api/v1/forum/posts/{self.newest.pk}/comments/'
        reply = self.student.post(url, {'contenido': 'Primera respuesta', 'parent': parent.pk}, format='json')
        self.assertEqual(reply.status_code, 201)
        self.assertEqual(reply.data['parent_id'], parent.pk)
        nested = self.student.post(url, {'contenido': 'Respuesta a la respuesta', 'parent': reply.data['id']}, format='json')
        self.assertEqual(nested.status_code, 201)
        self.assertEqual(nested.data['parent_id'], reply.data['id'])
        self.assertEqual(nested.data['responde_a'], self.ana.full_name)
        record = ForumComment.objects.get(pk=nested.data['id'])
        self.assertEqual(record.post_id, self.newest.pk)
        self.assertEqual(record.versions.get().action_user_id, self.ana.pk)
        other = self.comment(self.new, self.beto, 'Otra publicación')
        deleted = ForumComment.objects.filter(post=self.newest, versions__audit_status=AuditStatus.DELETED).first()
        for pk in (other.pk, deleted.pk):
            self.assertEqual(self.student.post(url, {'contenido': 'Respuesta', 'parent': pk}, format='json').status_code, 400)

    def test_comment_and_version_are_atomic(self):
        from apps.forum.services import create_comment
        before = ForumComment.objects.count()
        with patch('apps.forum.services.CommentVersion.objects.create', side_effect=RuntimeError('Fallo de prueba')):
            with self.assertRaises(RuntimeError):
                create_comment(self.ana, self.newest.pk, 'Hola')
        self.assertEqual(ForumComment.objects.count(), before)

    def test_creates_post_and_initial_version_with_authenticated_author(self):
        code = StudentCode.objects.get(code='00201')
        semester = CurriculumSemester.objects.create(curriculum=code.curriculum, number=1)
        CurriculumCourse.objects.create(course=self.fisica, semester=semester)
        response = self.student.post('/api/v1/forum/posts/', {
            'materia': self.fisica.pk, 'titulo': '  Duda de física  ', 'contenido': '  ¿Cómo se resuelve?  ',
            'autor': self.beto.pk, 'fecha': '2000-01-01',
        }, format='json')
        self.assertEqual(response.status_code, 201)
        post = ForumPost.objects.get(pk=response.data['id'])
        self.assertEqual(post.author_id, self.ana.pk)
        version = post.versions.get()
        self.assertEqual((version.title, version.content, version.version_number, version.action_user_id),
                         ('Duda de física', '¿Cómo se resuelve?', 1, self.ana.pk))
        self.assertEqual(response.data['autor'], self.ana.full_name)
        self.assertTrue(response.data['fecha'])
        self.assertEqual(self.titles()[0], 'Duda de física')
        self.assertEqual(self.student.get('/api/v1/forum/courses/').json()[0]['id'], self.fisica.pk)

    def test_rejects_missing_fields_blank_content_and_outside_curriculum(self):
        before = (ForumPost.objects.count(), PostVersion.objects.count())
        for data in ({}, {'materia': self.fisica.pk, 'titulo': 'Título', 'contenido': '   '},
                     {'materia': self.fisica.pk, 'titulo': 'Título', 'contenido': 'Contenido'}):
            with self.subTest(data=data):
                self.assertEqual(self.student.post('/api/v1/forum/posts/', data, format='json').status_code, 400)
        self.assertEqual((ForumPost.objects.count(), PostVersion.objects.count()), before)
        self.assertEqual(APIClient().post('/api/v1/forum/posts/', {}, format='json').status_code, 401)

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
                         [('De nada', self.ana.full_name), ('Fue un material muy útil, gracias!', None)])

        deleted = ForumPost.objects.exclude(pk__in=[self.old.pk, self.new.pk, self.newest.pk]).get()
        self.assertEqual(self.student.get(f'/api/v1/forum/posts/{deleted.pk}/').status_code, 404)
        self.assertEqual(APIClient().get('/api/v1/forum/posts/').status_code, 401)
