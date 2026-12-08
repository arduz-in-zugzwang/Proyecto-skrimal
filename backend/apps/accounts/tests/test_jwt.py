from unittest import skipUnless

from django.conf import settings
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import StudentCode, User


@skipUnless(settings.JWT_AVAILABLE, 'Requiere Simple JWT y las tablas de blacklist de pruebas.')
class AcademicAccessTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_pb_accounts')
        user = User.objects.get(ci='00007001-1A')
        user.set_password('Clave-demo-del-test!')
        user.save(update_fields=['password'])

    def setUp(self):
        cache.clear()
        self.web = APIClient(enforce_csrf_checks=True)
        self.api = '/api/v1/auth/'

    def post(self, client, path, data=None):
        csrf = client.get(self.api + 'csrf/').json()['csrfToken']
        return client.post(self.api + path, data or {}, format='json', HTTP_X_CSRFTOKEN=csrf)

    def login(self, client, code):
        response = self.post(client, 'login/', {'codigo': code, 'password': 'Clave-demo-del-test!'})
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.cookies['skrimal_refresh']['httponly'])
        self.assertNotIn('refresh', response.data)
        client.credentials(HTTP_AUTHORIZATION='Bearer ' + response.data['access'])
        return response

    def test_switch_restore_logout_and_independent_access(self):
        second = APIClient(enforce_csrf_checks=True)
        self.login(self.web, '00201')
        self.login(second, '00201')
        old_refresh = self.web.cookies['skrimal_refresh'].value
        self.assertEqual(self.post(self.web, 'active-code/', {'codigo': '00101'}).status_code, 403)
        switched = self.post(self.web, 'active-code/', {'codigo': '00202'})
        self.assertEqual(switched.status_code, 200)
        self.assertEqual(switched.data['contexto']['codigo'], '00202')
        self.assertEqual(self.web.get(self.api + 'me/').status_code, 401)
        replay = APIClient()
        replay.cookies['skrimal_refresh'] = old_refresh
        self.assertEqual(self.post(replay, 'refresh/').status_code, 401)
        restored = self.post(self.web, 'refresh/')
        self.assertEqual(restored.data['contexto']['codigo'], '00202')
        self.web.credentials(HTTP_AUTHORIZATION='Bearer ' + restored.data['access'])
        self.assertEqual(self.post(self.web, 'logout/').status_code, 204)
        self.assertEqual(self.web.get(self.api + 'me/').status_code, 401)
        self.assertEqual(self.post(self.web, 'refresh/').status_code, 401)
        self.assertEqual(second.get(self.api + 'me/').data['contexto']['codigo'], '00201')

    def test_blocked_code_and_credentials(self):
        self.assertEqual(self.post(self.web, 'login/', {'codigo': '00201', 'password': 'incorrecta'}).status_code, 401)
        self.assertEqual(self.web.get(self.api + 'me/').status_code, 401)
        self.login(self.web, '00201')
        StudentCode.objects.filter(code='00201').update(is_active=False)
        self.assertEqual(self.web.get(self.api + 'me/').status_code, 401)
        self.assertIn(self.post(self.web, 'refresh/').status_code, (401, 403))

    def test_different_access_and_refresh_cannot_be_mixed(self):
        other = APIClient()
        self.login(self.web, '00201')
        self.login(other, '00201')
        self.web.cookies['skrimal_refresh'] = other.cookies['skrimal_refresh'].value
        self.assertEqual(self.post(self.web, 'active-code/', {'codigo': '00202'}).status_code, 401)

    def test_cookie_endpoints_require_csrf(self):
        for path in ('login/', 'refresh/', 'active-code/', 'logout/', 'register/'):
            response = self.web.post(self.api + path, {}, format='json')
            self.assertEqual(response.status_code, 403, path)

    def test_either_code_with_same_password_and_disabled_account(self):
        for code in ('00201', '00202'):
            result = self.login(self.web, code)
            self.assertEqual(result.data['contexto']['codigo'], code)
        User.objects.filter(ci='00007001-1A').update(is_active=False)
        self.assertEqual(self.web.get(self.api + 'me/').status_code, 401)
        self.assertEqual(self.post(self.web, 'refresh/').status_code, 401)
        self.assertEqual(self.post(self.web, 'login/', {'codigo': '00202', 'password': 'Clave-demo-del-test!'}).status_code, 401)

    def test_expired_access_requires_refresh(self):
        from datetime import timedelta
        from rest_framework_simplejwt.tokens import AccessToken

        result = self.login(self.web, '00201')
        access = AccessToken(result.data['access'])
        access.set_exp(lifetime=timedelta(seconds=-5))
        self.web.credentials(HTTP_AUTHORIZATION='Bearer ' + str(access))
        self.assertEqual(self.web.get(self.api + 'me/').status_code, 401)
        self.assertEqual(self.post(self.web, 'refresh/').status_code, 200)
