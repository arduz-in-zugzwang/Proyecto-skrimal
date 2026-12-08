"""PB-15: solo el administrador desactiva y reactiva cuentas, con motivo, y queda auditado."""
from unittest import skipUnless

from django.conf import settings
from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import Role, User
from apps.audit.models import Audit, AuditAction

PASSWORD = 'Clave-demo-del-test!'


@skipUnless(settings.JWT_AVAILABLE, 'Requiere Simple JWT y las tablas de blacklist de pruebas.')
class AccountStatusAdminTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_pb_accounts')
        cls.student = User.objects.get(ci='00007001-1A')
        cls.student.set_password(PASSWORD)
        cls.student.save(update_fields=['password'])
        role, _ = Role.objects.get_or_create(name='Administrador')
        cls.admin = User.objects.create_superuser(ci='9000001', full_name='Admin de prueba', role=role,
                                                  password='Clave-admin-del-test!')

    def setUp(self):
        cache.clear()
        self.changelist = reverse('admin:accounts_user_changelist')

    def run_action(self, action, reason=None):
        data = {'action': action, '_selected_action': [self.student.pk]}
        if reason is not None:
            data.update(confirmar='1', motivo=reason)
        return self.client.post(self.changelist, data)

    def student_login(self):
        client = APIClient()
        response = client.post('/api/v1/auth/extension/login/', {'codigo': '00201', 'password': PASSWORD},
                               format='json')
        if response.status_code == 200:
            client.credentials(HTTP_AUTHORIZATION='Bearer ' + response.data['access'])
        return client, response.status_code

    def test_only_an_admin_with_a_reason_can_change_the_status(self):
        self.client.force_login(self.student)
        self.assertEqual(self.run_action('deactivate_accounts', reason='x').status_code, 302)  # va al login

        self.client.force_login(self.admin)
        self.assertContains(self.run_action('deactivate_accounts', reason='   '), 'Debes escribir el motivo.')
        self.student.refresh_from_db()
        self.assertTrue(self.student.is_active)
        self.assertFalse(Audit.objects.exists())

    def test_deactivating_ends_access_and_reactivating_restores_it(self):
        self.client.force_login(self.admin)
        session, status = self.student_login()
        self.assertEqual(status, 200)

        self.run_action('deactivate_accounts', reason='Uso indebido de la plataforma')
        self.assertEqual(session.get('/api/v1/auth/me/').status_code, 401)  # la sesión abierta se corta
        self.assertEqual(self.student_login()[1], 401)                       # y no puede volver a entrar

        audit = Audit.objects.get(action=AuditAction.DEACTIVATED)
        self.assertEqual((audit.actor, audit.record_id, audit.reason),
                         (self.admin, self.student.pk, 'Uso indebido de la plataforma'))
        self.assertEqual(audit.details.get().new_value, 'False')

        self.run_action('reactivate_accounts', reason='Revisión aprobada')
        self.assertEqual(self.student_login()[1], 200)
        self.assertTrue(Audit.objects.filter(action=AuditAction.REACTIVATED, reason='Revisión aprobada').exists())
