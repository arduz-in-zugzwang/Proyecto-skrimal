"""Login de la extensión: funciona desde chrome-extension:// y moz-extension://, sin cookies."""
from unittest import skipUnless

from django.conf import settings
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import User

PASSWORD = 'Clave-demo-del-test!'


@skipUnless(settings.JWT_AVAILABLE, 'Requiere Simple JWT y las tablas de blacklist de pruebas.')
class ExtensionAuthTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_pb_accounts')
        student = User.objects.get(ci='00007001-1A')
        student.set_password(PASSWORD)
        student.save(update_fields=['password'])

    def setUp(self):
        cache.clear()

    def post(self, path, data, origin='chrome-extension://abcdefghijklmnop'):
        client = APIClient(enforce_csrf_checks=True)
        return client.post('/api/v1/auth/extension/' + path, data, format='json', HTTP_ORIGIN=origin)

    def test_extension_logs_in_without_cookies_and_renews_access(self):
        wrong = self.post('login/', {'codigo': '00201', 'password': 'otra'})
        self.assertEqual(wrong.status_code, 401)

        for origin in ('chrome-extension://abcdefghijklmnop', 'moz-extension://3f2a1b7c-uuid'):
            response = self.post('login/', {'codigo': '00201', 'password': PASSWORD}, origin)
            self.assertEqual(response.status_code, 200, response.content)
            self.assertEqual(response.data['contexto']['codigo'], '00201')
            self.assertNotIn('skrimal_refresh', response.cookies)

        api = APIClient()
        api.credentials(HTTP_AUTHORIZATION='Bearer ' + response.data['access'])
        self.assertEqual(api.get('/api/v1/auth/me/').status_code, 200)
        self.assertIn('access', self.post('refresh/', {'refresh': response.data['refresh']}).data)

    def test_logout_revokes_the_session(self):
        tokens = self.post('login/', {'codigo': '00201', 'password': PASSWORD}).data
        self.assertEqual(self.post('logout/', {'refresh': tokens['refresh']}).status_code, 204)
        self.assertEqual(self.post('refresh/', {'refresh': tokens['refresh']}).status_code, 401)
        api = APIClient()
        api.credentials(HTTP_AUTHORIZATION='Bearer ' + tokens['access'])
        self.assertEqual(api.get('/api/v1/auth/me/').status_code, 401)
