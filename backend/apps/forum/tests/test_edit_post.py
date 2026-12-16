from concurrent.futures import ThreadPoolExecutor
from queue import Queue
from time import monotonic, sleep
from unittest import skipUnless
from unittest.mock import patch

from django.conf import settings
from django.core.cache import cache
from django.core.management import call_command
from django.db import connection, connections, transaction
from django.test import TestCase, TransactionTestCase, skipUnlessDBFeature
from rest_framework.test import APIClient

from apps.accounts.models import StudentCode
from apps.catalog.models import AcademicArea, Course, CurriculumCourse, CurriculumSemester
from apps.forum.models import AuditStatus, CommentVersion, ForumComment, ForumPost, PostVersion
from apps.forum.services import create_post, edit_post

from .test_posts import MINE_URL, PASSWORD


def course_in(code, course_code, name):
    area, _ = AcademicArea.objects.get_or_create(name='Área de prueba')
    semester, _ = CurriculumSemester.objects.get_or_create(curriculum=code.curriculum, number=1)
    course = Course.objects.create(code=course_code, name=name, credits=4, academic_area=area)
    CurriculumCourse.objects.create(course=course, semester=semester)
    return course


def prepare_post():
    call_command('seed_pb_accounts', verbosity=0)
    code = StudentCode.objects.select_related('user', 'curriculum').get(code='00201')
    original = course_in(code, 'PB24-A', 'Física')
    post = create_post(code.user, code, original.pk, 'Título inicial', 'Contenido inicial')
    return code, post


@skipUnless(settings.JWT_AVAILABLE, 'Requiere JWT académico.')
class EditPostTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.code, cls.post = prepare_post()
        cls.code.user.set_password(PASSWORD)
        cls.code.user.save(update_fields=['password'])
        cls.other_code = StudentCode.objects.get(code='00202')
        cls.replacement = course_in(cls.code, 'PB24-B', 'Álgebra')

    def setUp(self):
        cache.clear()
        self.web = APIClient(enforce_csrf_checks=True)
        login = self.auth_post('login', {'codigo': self.code.code, 'password': PASSWORD})
        self.assertEqual(login.status_code, 200)
        self.web.credentials(HTTP_AUTHORIZATION='Bearer ' + login.data['access'])
        self.url = f'/api/v1/forum/posts/{self.post.pk}/'

    def auth_post(self, path, data):
        csrf = self.web.get('/api/v1/auth/csrf/').json()['csrfToken']
        return self.web.post(f'/api/v1/auth/{path}/', data, format='json', HTTP_X_CSRFTOKEN=csrf)

    def edit(self, data):
        return self.web.patch(self.url, data, format='json')

    def test_partial_changes_create_consecutive_versions_and_preserve_identity_and_thread(self):
        comment = ForumComment.objects.create(post=self.post, author=self.code.user)
        CommentVersion.objects.create(comment=comment, content='Un comentario', action_user=self.code.user)
        before = self.web.get(self.url).json()
        original_version = self.post.versions.values().get()
        title, content, course_id = before['titulo'], before['contenido'], self.post.course_id
        edits = (
            ({'titulo': '  Título corregido  '}, 'Título corregido', content, course_id),
            ({'contenido': '  Contenido actualizado  '}, 'Título corregido', 'Contenido actualizado', course_id),
            ({'materia': self.replacement.pk}, 'Título corregido', 'Contenido actualizado', self.replacement.pk),
            ({'titulo': 'Título conjunto', 'contenido': 'Contenido conjunto', 'materia': course_id},
             'Título conjunto', 'Contenido conjunto', course_id),
        )
        expected_versions = [(1, title, content, AuditStatus.CREATED, self.code.user_id)]
        for number, (data, title, content, course_id) in enumerate(edits, start=2):
            with self.subTest(version=number):
                response = self.edit(data)
                self.assertEqual(response.status_code, 200)
                result = response.json()
                self.assertEqual((result['titulo'], result['contenido'], result['materia']['id']),
                                 (title, content, course_id))
                for field in ('id', 'autor', 'fecha'):
                    self.assertEqual(result[field], before[field])
                expected_versions.append((number, title, content, AuditStatus.MODIFIED, self.code.user_id))
        detail = self.web.get(self.url).json()
        self.assertEqual(detail.pop('comentarios'), before['comentarios'])
        self.assertEqual(detail, result)
        self.post.refresh_from_db()
        self.assertEqual(self.post.author_id, self.code.user_id)
        self.assertEqual(self.post.origin_student_code_id, self.code.pk)
        self.assertEqual(self.post.versions.values().get(version_number=1), original_version)
        self.assertEqual(list(self.post.versions.order_by('version_number').values_list(
            'version_number', 'title', 'content', 'audit_status', 'action_user_id')), expected_versions)

    def test_edit_is_visible_in_general_filtered_detail_and_mine(self):
        response = self.edit({'contenido': 'Material revisado', 'materia': self.replacement.pk})
        self.assertEqual(response.status_code, 200)
        expected = response.json()
        for url in ('/api/v1/forum/posts/', '/api/v1/forum/posts/?materia=algebra', MINE_URL):
            self.assertEqual(self.web.get(url).json(), [expected])
        self.assertEqual(self.web.get('/api/v1/forum/posts/?materia=fisica').json(), [])
        self.assertEqual(self.web.get(self.url).json(), {**expected, 'comentarios': []})

    def test_edit_from_other_career_is_not_found(self):
        switched = self.auth_post('active-code', {'codigo': self.other_code.code})
        self.assertEqual(switched.status_code, 200)
        self.assertEqual(self.edit({'titulo': 'Título corregido'}).status_code, 401)
        self.web.credentials(HTTP_AUTHORIZATION='Bearer ' + switched.data['access'])
        self.assertEqual(self.web.get('/api/v1/forum/courses/').json(), [])
        before = ForumPost.objects.values().get(pk=self.post.pk)
        response = self.edit({'contenido': 'Texto de otra carrera'})
        self.assertEqual(response.status_code, 404)
        self.assertEqual(ForumPost.objects.values().get(pk=self.post.pk), before)
        self.assertEqual(self.post.versions.count(), 1)
        self.assertEqual(self.web.get(self.url).status_code, 200)

    def test_no_effective_change_does_not_add_version(self):
        self.post.versions.update(title=None)
        before = self.web.get(self.url).json()
        response = self.edit({'contenido': 'Contenido inicial', 'materia': self.post.course_id})
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json()['titulo'])
        self.assertEqual(response.json(), {key: value for key, value in before.items() if key != 'comentarios'})
        repeat = self.edit({'contenido': ' Contenido inicial ', 'materia': self.post.course_id})
        self.assertEqual(repeat.status_code, 200)
        self.assertEqual(repeat.json(), response.json())
        self.assertEqual(self.post.versions.count(), 1)

    def test_rejects_unknown_protected_empty_or_wrongly_typed_fields(self):
        invalid = [{}, [], {'titulo': None}, {'contenido': None}, {'materia': None},
                   {'titulo': ' '}, {'contenido': '   '}, {'titulo': 'x' * 9}, {'contenido': 'x' * 9},
                   {'titulo': 'x' * 251}, {'contenido': 'x' * 40001}, {'titulo': 1234567890},
                   {'contenido': 1234567890}, {'contenido': ['texto']}, {'titulo': {}},
                   {'materia': 0}, {'materia': -1}, {'materia': '1'}, {'materia': True}, {'materia': 1.0}]
        for field in ('autor', 'author_id', 'fecha', 'id', 'audit_status', 'version_number',
                      'action_at', 'action_user', 'origin_student_code', 'desconocido'):
            invalid.append({field: 1, 'titulo': 'Título válido'})
        for payload in invalid:
            with self.subTest(fields=list(payload)):
                self.assertEqual(self.edit(payload).status_code, 400)
        self.assertEqual(self.post.versions.count(), 1)
        self.assertEqual(self.post.versions.get().title, 'Título inicial')

    def test_inclusive_text_limits(self):
        for title_length, content_length in ((10, 10), (250, 40000)):
            response = self.edit({'titulo': 'a' * title_length, 'contenido': 'b' * content_length})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(response.json()['titulo']), title_length)
            self.assertEqual(len(response.json()['contenido']), content_length)

    def test_rejects_unavailable_replacement_courses(self):
        outside = course_in(self.other_code, 'PB24-C', 'Programación')
        self.replacement.is_active = False
        self.replacement.save(update_fields=['is_active'])
        for course_id in (self.replacement.pk, outside.pk, 999999):
            with self.subTest(course_id=course_id):
                self.assertEqual(self.edit({'materia': course_id}).status_code, 400)
        self.assertEqual(self.post.versions.count(), 1)
        self.assertEqual(ForumPost.objects.get(pk=self.post.pk).course_id, self.post.course_id)

    def test_unavailable_posts_return_404_and_foreign_detail_remains_readable(self):
        other = StudentCode.objects.get(code='00101').user
        other.full_name = self.code.user.full_name
        other.save(update_fields=['full_name'])
        foreign = ForumPost.objects.create(author=other, course_id=self.post.course_id)
        PostVersion.objects.create(post=foreign, title='Título ajeno', content='Contenido ajeno', action_user=other)
        missing_version = ForumPost.objects.create(author=self.code.user, course_id=self.post.course_id)
        PostVersion.objects.create(post=self.post, version_number=2, content='Contenido inicial',
                                   audit_status=AuditStatus.DELETED, action_user=self.code.user)
        self.assertEqual(self.web.get(f'/api/v1/forum/posts/{foreign.pk}/').status_code, 200)
        count = PostVersion.objects.count()
        for pk in (foreign.pk, self.post.pk, missing_version.pk, 999999):
            for payload in ({'titulo': 'Título editado'}, {'autor': self.code.user_id}):
                with self.subTest(pk=pk, fields=list(payload)):
                    response = self.web.patch(f'/api/v1/forum/posts/{pk}/', payload, format='json')
                    self.assertEqual(response.status_code, 404)
        self.assertEqual(PostVersion.objects.count(), count)

    def test_anonymous_and_inactive_code_cannot_edit(self):
        payload = {'titulo': 'Título editado'}
        self.assertEqual(APIClient().patch(self.url, payload, format='json').status_code, 401)
        StudentCode.objects.filter(pk=self.code.pk).update(is_active=False)
        self.assertEqual(self.edit(payload).status_code, 401)
        self.assertEqual(self.post.versions.count(), 1)

    def test_version_failure_rolls_back_course_change(self):
        with patch.object(PostVersion.objects, 'create', side_effect=RuntimeError('Fallo de prueba')):
            with self.assertRaises(RuntimeError):
                edit_post(self.code.user, self.code, self.post.pk, {'materia': self.replacement.pk})
        self.assertEqual(ForumPost.objects.get(pk=self.post.pk).course_id, self.post.course_id)
        self.assertEqual(self.post.versions.count(), 1)


class ConcurrentEditPostTests(TransactionTestCase):
    @skipUnlessDBFeature('has_select_for_update')
    def test_waiting_writer_merges_with_latest_committed_version(self):
        code, post = prepare_post()
        writer_pid = Queue()

        def second_writer():
            try:
                with connection.cursor() as cursor:
                    cursor.execute('SELECT pg_backend_pid()')
                    writer_pid.put(cursor.fetchone()[0])
                edit_post(code.user, code, post.pk, {'titulo': 'Título segundo'})
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=1) as pool:
            with transaction.atomic():
                edit_post(code.user, code, post.pk, {'titulo': 'Título primero', 'contenido': 'Texto del primero'})
                pending = pool.submit(second_writer)
                pid = writer_pid.get(timeout=10)
                # El segundo editor debe esperar a este backend antes de poder leer la versión 2.
                with connection.cursor() as cursor:
                    deadline = monotonic() + 10
                    while monotonic() < deadline:
                        cursor.execute('SELECT pg_backend_pid() = ANY(pg_blocking_pids(%s))', [pid])
                        if cursor.fetchone()[0]:
                            break
                        sleep(0.02)
                    else:
                        self.fail('El segundo escritor no esperó el bloqueo del primero.')
            pending.result(timeout=10)

        self.assertEqual(list(post.versions.order_by('version_number').values_list(
            'version_number', 'title', 'content', 'audit_status')), [
            (1, 'Título inicial', 'Contenido inicial', AuditStatus.CREATED),
            (2, 'Título primero', 'Texto del primero', AuditStatus.MODIFIED),
            (3, 'Título segundo', 'Texto del primero', AuditStatus.MODIFIED),
        ])
