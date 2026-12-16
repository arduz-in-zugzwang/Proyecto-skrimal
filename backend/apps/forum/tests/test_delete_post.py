from concurrent.futures import ThreadPoolExecutor
from queue import Queue
from time import monotonic, sleep
from unittest import skipUnless
from unittest.mock import patch

from django.conf import settings
from django.core.cache import cache
from django.db import connection, connections, transaction
from django.http import Http404
from django.test import TestCase, TransactionTestCase
from rest_framework.test import APIClient

from apps.accounts.models import StudentCode
from apps.forum.models import AuditStatus, CommentVersion, ForumComment, ForumPost, PostVersion
from apps.forum.services import create_comment, delete_post, edit_post, visible_post
from apps.notifications.models import Notification, NotificationStudentCode, NotificationType

from .test_edit_post import prepare_post
from .test_posts import MINE_URL, PASSWORD


@skipUnless(settings.JWT_AVAILABLE, 'Requiere JWT académico.')
class DeletePostTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.code, cls.post = prepare_post()
        cls.code.user.set_password(PASSWORD)
        cls.code.user.save(update_fields=['password'])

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

    def test_delete_appends_version_and_preserves_post_thread_and_notification_references(self):
        edit_post(self.code.user, self.code, self.post.pk, {'contenido': 'Contenido revisado'})
        original = ForumPost.objects.values().get(pk=self.post.pk)
        history = list(self.post.versions.order_by('version_number').values())
        reader = StudentCode.objects.get(code='00101')
        root = create_comment(reader.user, self.post.pk, 'Comentario inicial')
        reply = create_comment(self.code.user, self.post.pk, 'Respuesta al comentario', parent=root.pk)
        comments = ForumComment.objects.filter(post=self.post).order_by('pk').values()
        versions = CommentVersion.objects.filter(comment__post=self.post).order_by('pk').values()
        thread_before = list(comments), list(versions)
        for kind, comment in ((NotificationType.POST, None), (NotificationType.COMMENT, reply)):
            notice = Notification.objects.create(kind=kind, title='Aviso de prueba', message='Prueba',
                                                 post=self.post, comment=comment)
            NotificationStudentCode.objects.create(notification=notice, student_code=reader)
        notices = Notification.objects.filter(post=self.post).order_by('pk').values()
        recipients = NotificationStudentCode.objects.filter(notification__post=self.post).order_by('pk').values()
        notices_before = list(notices), list(recipients)

        response = self.web.delete(self.url)
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response.content, b'')
        self.assertEqual(ForumPost.objects.values().get(pk=self.post.pk), original)
        self.assertEqual(ForumPost.objects.get(pk=self.post.pk).origin_student_code_id, self.code.pk)
        self.assertEqual(list(self.post.versions.filter(version_number__lte=2).order_by('version_number').values()),
                         history)
        deleted = self.post.versions.get(version_number=3)
        self.assertEqual((deleted.audit_status, deleted.action_user_id, deleted.title, deleted.content),
                         (AuditStatus.DELETED, self.code.user_id, history[-1]['title'], history[-1]['content']))
        self.assertEqual((list(comments.all()), list(versions.all())), thread_before)
        self.assertEqual((list(notices.all()), list(recipients.all())), notices_before)

    def test_deleted_post_is_absent_from_reads_and_rejects_further_writes(self):
        self.post.versions.update(title=None)
        lists = ('/api/v1/forum/posts/', '/api/v1/forum/posts/?materia=fisica', MINE_URL)
        for url in lists:
            self.assertEqual([row['id'] for row in self.web.get(url).json()], [self.post.pk])
        self.assertEqual(self.web.delete(self.url).status_code, 204)
        for url in lists:
            response = self.web.get(url)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), [])
        self.assertEqual(self.web.get(self.url).status_code, 404)
        self.assertEqual(self.web.delete(self.url).status_code, 404)
        self.assertEqual(self.web.patch(self.url, {'titulo': 'Título actualizado'}, format='json').status_code, 404)
        self.assertEqual(self.web.post(self.url + 'comments/', {'contenido': 'Comentario tardío'},
                                       format='json').status_code, 404)
        self.assertEqual(self.post.versions.count(), 2)
        self.assertIsNone(self.post.versions.get(version_number=2).title)
        self.assertFalse(self.post.comments.exists())

    def test_rejects_foreign_missing_and_unversioned_posts(self):
        other = StudentCode.objects.get(code='00101').user
        other.full_name = self.code.user.full_name
        other.save(update_fields=['full_name'])
        foreign = ForumPost.objects.create(author=other, course_id=self.post.course_id)
        PostVersion.objects.create(post=foreign, content='Contenido ajeno', action_user=other)
        unversioned = ForumPost.objects.create(author=self.code.user, course_id=self.post.course_id)
        before = PostVersion.objects.count()
        for pk in (foreign.pk, unversioned.pk, 999999):
            with self.subTest(pk=pk):
                response = self.web.delete(f'/api/v1/forum/posts/{pk}/?user_id={other.pk}',
                                           {'autor': other.pk}, format='json')
                self.assertEqual(response.status_code, 404)
        self.assertEqual(PostVersion.objects.count(), before)
        self.assertIsNotNone(visible_post(foreign.pk))

    def test_legacy_post_without_origin_is_visible_but_not_manageable(self):
        legacy = ForumPost.objects.create(author=self.code.user, course_id=self.post.course_id)
        PostVersion.objects.create(post=legacy, title='Histórica', content='Contenido histórico',
                                   action_user=self.code.user)
        self.assertEqual(self.web.get(f'/api/v1/forum/posts/{legacy.pk}/').status_code, 200)
        self.assertEqual(self.web.delete(f'/api/v1/forum/posts/{legacy.pk}/').status_code, 404)
        self.assertEqual(legacy.versions.count(), 1)

    def test_requires_live_jwt_and_rejects_delete_from_another_code(self):
        anonymous = APIClient()
        self.assertEqual(anonymous.delete(self.url).status_code, 401)
        anonymous.credentials(HTTP_AUTHORIZATION='Bearer invalido')
        self.assertEqual(anonymous.delete(self.url).status_code, 401)
        switched = self.auth_post('active-code', {'codigo': '00202'})
        self.assertEqual(switched.status_code, 200)
        self.assertEqual(self.web.delete(self.url).status_code, 401)
        self.assertEqual(self.post.versions.count(), 1)
        self.web.credentials(HTTP_AUTHORIZATION='Bearer ' + switched.data['access'])
        self.assertEqual(self.web.delete(self.url).status_code, 404)
        self.assertEqual(self.post.versions.count(), 1)
        back = self.auth_post('active-code', {'codigo': self.code.code})
        self.assertEqual(back.status_code, 200)
        self.web.credentials(HTTP_AUTHORIZATION='Bearer ' + back.data['access'])
        self.assertEqual(self.web.delete(self.url).status_code, 204)
        self.assertEqual(self.post.versions.get(version_number=2).action_user_id, self.code.user_id)

    def test_failed_delete_rolls_back_even_after_insert(self):
        insert = PostVersion.objects.create

        def fail_after_insert(**fields):
            insert(**fields)
            raise RuntimeError('Fallo de escritura simulado')

        with patch.object(PostVersion.objects, 'create', side_effect=fail_after_insert):
            with self.assertRaises(RuntimeError):
                delete_post(self.code.user, self.code, self.post.pk)
        self.assertEqual(self.post.versions.count(), 1)
        self.assertEqual(self.web.get(self.url).status_code, 200)
        self.assertEqual(self.web.delete(self.url).status_code, 204)


@skipUnless(connection.vendor == 'postgresql', 'Comprueba bloqueos de fila en PostgreSQL.')
class ConcurrentDeletePostTests(TransactionTestCase):
    def setUp(self):
        self.code, self.post = prepare_post()
        self.reader = StudentCode.objects.get(code='00101').user

    def edit(self):
        edit_post(self.code.user, self.code, self.post.pk, {'contenido': 'Contenido editado'})

    def delete(self):
        delete_post(self.code.user, self.code, self.post.pk)

    def comment(self):
        create_comment(self.reader, self.post.pk, 'Comentario concurrente')

    def run_in_order(self, first, second, *, second_not_found=False):
        worker_pid = Queue()

        def run_second():
            try:
                with connection.cursor() as cursor:
                    cursor.execute('SELECT pg_backend_pid()')
                    worker_pid.put(cursor.fetchone()[0])
                second()
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=1) as pool:
            with transaction.atomic():
                first()
                pending = pool.submit(run_second)
                pid = worker_pid.get(timeout=10)
                with connection.cursor() as cursor:
                    deadline = monotonic() + 10
                    while monotonic() < deadline:
                        cursor.execute('SELECT pg_backend_pid() = ANY(pg_blocking_pids(%s))', [pid])
                        if cursor.fetchone()[0]:
                            break
                        sleep(0.02)
                    else:
                        self.fail('PostgreSQL no registró la espera del segundo escritor.')
            if second_not_found:
                with self.assertRaises(Http404):
                    pending.result(timeout=10)
            else:
                pending.result(timeout=10)

    def assert_deleted(self, *, edited=False, commented=False):
        expected = [(1, AuditStatus.CREATED, 'Contenido inicial')]
        if edited:
            expected.append((2, AuditStatus.MODIFIED, 'Contenido editado'))
        expected.append((len(expected) + 1, AuditStatus.DELETED, expected[-1][2]))
        self.assertEqual(list(self.post.versions.order_by('version_number').values_list(
            'version_number', 'audit_status', 'content')), expected)
        self.assertIsNone(visible_post(self.post.pk))
        self.assertEqual(self.post.comments.count(), int(commented))
        versions = CommentVersion.objects.filter(comment__post=self.post).values_list('action_user_id', 'content')
        self.assertEqual(list(versions), [(self.reader.pk, 'Comentario concurrente')] if commented else [])

    def test_edit_then_delete(self):
        self.run_in_order(self.edit, self.delete)
        self.assert_deleted(edited=True)

    def test_delete_then_edit(self):
        self.run_in_order(self.delete, self.edit, second_not_found=True)
        self.assert_deleted()

    def test_two_deletions(self):
        self.run_in_order(self.delete, self.delete, second_not_found=True)
        self.assert_deleted()

    def test_comment_then_delete(self):
        self.run_in_order(self.comment, self.delete)
        self.assert_deleted(commented=True)

    def test_delete_then_comment(self):
        self.run_in_order(self.delete, self.comment, second_not_found=True)
        self.assert_deleted()
