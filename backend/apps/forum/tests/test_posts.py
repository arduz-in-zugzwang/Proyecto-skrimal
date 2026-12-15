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
MINE_URL = '/api/v1/forum/posts/mine/'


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
        self.assertEqual(post.origin_student_code_id, code.pk)
        self.assertEqual(self.titles()[0], 'Duda de física')
        attempted = self.student.post('/api/v1/forum/posts/', {
            'materia': self.fisica.pk, 'titulo': 'Intento de origen ajeno', 'contenido': 'Contenido suficiente.',
            'origin_student_code': self.ana_other_code.pk,
        }, format='json')
        self.assertEqual(attempted.status_code, 201)
        self.assertEqual(ForumPost.objects.get(pk=attempted.data['id']).origin_student_code_id, code.pk)
        from rest_framework.exceptions import PermissionDenied
        from apps.forum.services import create_post
        with self.assertRaises(PermissionDenied):
            create_post(self.ana, self.beto_code, self.fisica.pk, 'Título ajeno', 'Contenido suficiente.')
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
        cls.ana_code = StudentCode.objects.get(code='00201')
        cls.ana_other_code = StudentCode.objects.get(code='00202')
        cls.beto_code = StudentCode.objects.get(code='00301')
        area = AcademicArea.objects.create(name='Ciencia informática')
        cls.algoritmica = Course.objects.create(academic_area=area, code='SIS-210', name='Algorítmica II', credits=5)
        cls.fisica = Course.objects.create(academic_area=area, code='FIS-101', name='Física I', credits=5)

        now = timezone.now()
        cls.old = cls.post(cls.beto, cls.algoritmica, 'Apuntes viejos', now - timedelta(days=3),
                           student_code=cls.beto_code)
        cls.new = cls.post(cls.ana, cls.fisica, 'Ejercicios de física', now - timedelta(days=1),
                           student_code=cls.ana_code)
        cls.newest = cls.post(cls.beto, cls.algoritmica, 'Apuntes para el parcial 2', now,
                              student_code=cls.beto_code)
        deleted = cls.post(cls.ana, cls.algoritmica, 'Publicación borrada', now,
                           student_code=cls.ana_code)
        PostVersion.objects.create(post=deleted, version_number=2, content='x', action_user=cls.ana,
                                   audit_status=AuditStatus.DELETED)

        first = cls.comment(cls.newest, cls.ana, 'Fue un material muy útil, gracias!')
        cls.comment(cls.newest, cls.beto, 'De nada', parent=first)
        gone = cls.comment(cls.newest, cls.ana, 'Comentario borrado')
        CommentVersion.objects.create(comment=gone, version_number=2, content='x', action_user=cls.ana,
                                      audit_status=AuditStatus.DELETED)

    @staticmethod
    def post(author, course, title, when, student_code=None):
        post = ForumPost.objects.create(author=author, course=course, origin_student_code=student_code)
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

    def test_mine_returns_only_visible_posts_for_active_code_in_publication_order(self):
        self.beto.full_name = self.ana.full_name
        self.beto.save(update_fields=['full_name'])
        ForumPost.objects.create(author=self.ana, course=self.fisica)  # Sin versión ni origen
        self.new.refresh_from_db()
        tied = self.post(self.ana, self.algoritmica, 'Apuntes de clase', self.new.published_at,
                         student_code=self.ana_code)
        older = self.post(self.ana, self.fisica, 'Apuntes anteriores', self.new.published_at - timedelta(days=1),
                          student_code=self.ana_code)
        other_context = self.post(self.ana, self.fisica, 'Publicación de IA', self.new.published_at,
                                  student_code=self.ana_other_code)
        PostVersion.objects.create(post=tied, version_number=2, title='Apuntes revisados',
                                   content='Contenido de la última versión', action_user=self.ana,
                                   audit_status=AuditStatus.MODIFIED)

        response = self.student.get(MINE_URL, {'user_id': self.beto.pk, 'autor': self.beto.pk,
                                               'codigo': self.ana_other_code.code})
        self.assertEqual(response.status_code, 200)
        posts = response.json()
        self.assertEqual([post['id'] for post in posts], [tied.pk, self.new.pk, older.pk])
        self.assertNotIn(other_context.pk, [post['id'] for post in posts])
        self.assertEqual(posts[0]['titulo'], 'Apuntes revisados')
        self.assertEqual(posts[0]['contenido'], 'Contenido de la última versión')
        general = self.student.get('/api/v1/forum/posts/').json()
        self.assertEqual(posts[0], next(post for post in general if post['id'] == tied.pk))
        self.assertIn(other_context.pk, [post['id'] for post in general])

    def test_mine_separates_shared_course_by_active_code(self):
        first_code = StudentCode.objects.get(code='00201')
        second_code = StudentCode.objects.get(code='00202')
        for code in (first_code, second_code):
            semester = CurriculumSemester.objects.create(curriculum=code.curriculum, number=1)
            CurriculumCourse.objects.create(course=self.fisica, semester=semester)

        first = APIClient()
        first_login = first.post('/api/v1/auth/extension/login/', {'codigo': first_code.code, 'password': PASSWORD},
                                 format='json')
        first.credentials(HTTP_AUTHORIZATION='Bearer ' + first_login.data['access'])
        first_post = first.post('/api/v1/forum/posts/', {
            'materia': self.fisica.pk, 'titulo': 'Publicación de Sistemas', 'contenido': 'Contenido compartido.',
        }, format='json')
        self.assertEqual(first_post.status_code, 201)

        second = APIClient()
        second_login = second.post('/api/v1/auth/extension/login/', {'codigo': second_code.code, 'password': PASSWORD},
                                   format='json')
        second.credentials(HTTP_AUTHORIZATION='Bearer ' + second_login.data['access'])
        second_post = second.post('/api/v1/forum/posts/', {
            'materia': self.fisica.pk, 'titulo': 'Publicación de IA', 'contenido': 'Contenido compartido.',
        }, format='json')
        self.assertEqual(second_post.status_code, 201)

        first_ids = [post['id'] for post in first.get(MINE_URL).json()]
        second_ids = [post['id'] for post in second.get(MINE_URL).json()]
        self.assertEqual(set(first_ids), {self.new.pk, first_post.data['id']})
        self.assertEqual(second_ids, [second_post.data['id']])
        general_ids = [post['id'] for post in first.get('/api/v1/forum/posts/').json()]
        self.assertIn(first_post.data['id'], general_ids)
        self.assertIn(second_post.data['id'], general_ids)

    def test_mine_excludes_legacy_posts_without_origin(self):
        legacy = self.post(self.ana, self.fisica, 'Publicación histórica', timezone.now())
        ids = [post['id'] for post in self.student.get(MINE_URL).json()]
        self.assertNotIn(legacy.pk, ids)
        self.assertEqual(self.student.get(f'/api/v1/forum/posts/{legacy.pk}/').status_code, 200)
        self.assertIn(legacy.pk, [post['id'] for post in self.student.get('/api/v1/forum/posts/').json()])

    def test_mine_is_empty_for_account_without_posts(self):
        code = StudentCode.objects.select_related('user').get(code='00101')
        code.user.set_password(PASSWORD)
        code.user.save(update_fields=['password'])
        client = APIClient()
        login = client.post('/api/v1/auth/extension/login/', {'codigo': code.code, 'password': PASSWORD},
                            format='json')
        self.assertEqual(login.status_code, 200)
        client.credentials(HTTP_AUTHORIZATION='Bearer ' + login.data['access'])
        response = client.get(MINE_URL)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), [])

    def test_mine_is_scoped_to_active_code_and_rejects_revoked_access(self):
        first_code = StudentCode.objects.get(code='00201')
        second_code = StudentCode.objects.get(code='00202')
        semester = CurriculumSemester.objects.create(curriculum=first_code.curriculum, number=1)
        CurriculumCourse.objects.create(course=self.fisica, semester=semester)
        second_post = self.post(self.ana, self.fisica, 'Publicación de IA', timezone.now(),
                                student_code=second_code)
        web = APIClient(enforce_csrf_checks=True)
        csrf = web.get('/api/v1/auth/csrf/').json()['csrfToken']
        login = web.post('/api/v1/auth/login/', {'codigo': first_code.code, 'password': PASSWORD},
                         format='json', HTTP_X_CSRFTOKEN=csrf)
        self.assertEqual(login.status_code, 200)
        web.credentials(HTTP_AUTHORIZATION='Bearer ' + login.data['access'])
        before = web.get(MINE_URL)
        self.assertEqual(before.status_code, 200)
        self.assertEqual([post['id'] for post in before.json()], [self.new.pk])

        csrf = web.get('/api/v1/auth/csrf/').json()['csrfToken']
        switched = web.post('/api/v1/auth/active-code/', {'codigo': '00202'}, format='json', HTTP_X_CSRFTOKEN=csrf)
        self.assertEqual(switched.status_code, 200)
        self.assertEqual(switched.data['contexto']['codigo'], '00202')
        self.assertEqual(web.get(MINE_URL).status_code, 401)
        web.credentials(HTTP_AUTHORIZATION='Bearer ' + switched.data['access'])
        after = web.get(MINE_URL)
        self.assertEqual(after.status_code, 200)
        self.assertEqual([post['id'] for post in after.json()], [second_post.pk])

    def test_mine_requires_authentication_and_an_active_code(self):
        self.assertEqual(APIClient().get(MINE_URL).status_code, 401)
        StudentCode.objects.filter(code='00201').update(is_active=False)
        self.assertEqual(self.student.get(MINE_URL).status_code, 401)
