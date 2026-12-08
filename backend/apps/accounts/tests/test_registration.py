from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.core.management import call_command, CommandError
from django.db import close_old_connections
from django.test import TestCase, TransactionTestCase, skipUnlessDBFeature
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.identifiers import canonical_ci
from apps.accounts.models import StudentCode, User
from apps.accounts.services import complete_registration


class RegistrationTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_pb_accounts', verbosity=0)

    def setUp(self):
        self.api = APIClient()
        cache.clear()
        self.identity = {'ci': '00007001', 'complemento': ' 1a '}
        self.payload = {**self.identity, 'codigo': '00202', 'password': 'Ejemplo-Roca-208!',
                        'confirmar_password': 'Ejemplo-Roca-208!', 'acepta_terminos': True}

    def lookup(self, **data):
        return self.api.post(reverse('registry-lookup'), data, format='json')

    def register(self, **updates):
        return self.api.post(reverse('registration'), {**self.payload, **updates}, format='json')

    def test_canonical_identifier(self):
        self.assertEqual(canonical_ci(' 001 ', ' a1 '), '001-A1')
        for number, suffix in [(1, ''), ('1-2', ''), ('12', 'a-1'), ('1' * 50, 'X')]:
            with self.subTest(number=number), self.assertRaises(ValidationError):
                canonical_ci(number, suffix)

    def test_registry_cases(self):
        for identity, codes in [
            ({'ci': '00007001'}, ['00101']), (self.identity, ['00201', '00202']),
            ({'ci': '00007003'}, ['00301', '00302', '00303']),
            ({'ci': '00007006', 'complemento': '2b'}, ['00601']),
        ]:
            response = self.lookup(**identity)
            self.assertEqual(response.status_code, 200)
            self.assertEqual([c['codigo'] for c in response.data['codigos']], codes)

    def test_unavailable(self):
        for ci in ['00007004', '00007005', '111111']:
            self.assertEqual(self.lookup(ci=ci).status_code, 400)
        self.assertEqual(self.lookup(ci=7001).status_code, 400)

    def test_register_once_preserves_all_codes_and_password_on_reseed(self):
        response = self.register()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['contexto']['codigo'], '00202')
        self.assertEqual(self.register(password='Otra-Frase-203!', confirmar_password='Otra-Frase-203!').status_code, 400)
        user = User.objects.get(ci='00007001-1A')
        before = user.password
        call_command('seed_pb_accounts', verbosity=0)
        user.refresh_from_db()
        self.assertTrue(user.check_password(self.payload['password']))
        self.assertEqual(user.password, before)
        self.assertEqual(user.student_codes.count(), 2)
        self.assertEqual(User.objects.count(), 6)
        self.assertEqual(StudentCode.objects.count(), 10)

    def test_reject_invalid_fields_foreign_and_inactive_codes(self):
        for fields in [{'codigo': '00101'}, {'acepta_terminos': False}, {'acepta_terminos': 'true'},
                       {'confirmar_password': 'otra'}, {'password': '1', 'confirmar_password': '1'},
                       {'ci': '00007006', 'complemento': '2B', 'codigo': '00602'}]:
            self.assertEqual(self.register(**fields).status_code, 400, fields)
        self.assertFalse(User.objects.get(ci='00007001-1A').has_usable_password())

    def test_ineligible_after_lookup(self):
        self.assertEqual(self.lookup(**self.identity).status_code, 200)
        User.objects.filter(ci='00007001-1A').update(is_active=False)
        self.assertEqual(self.register().status_code, 400)

    def test_csrf_and_no_role_escalation(self):
        web = APIClient(enforce_csrf_checks=True)
        self.assertEqual(web.post(reverse('registration'), self.payload, format='json').status_code, 403)
        csrf = web.get(reverse('csrf-token')).json()['csrfToken']
        response = web.post(reverse('registration'), {**self.payload, 'is_staff': True, 'role': 'Admin'},
                            format='json', HTTP_X_CSRFTOKEN=csrf)
        self.assertEqual(response.status_code, 201)
        user = User.objects.get(ci='00007001-1A')
        self.assertFalse(user.is_staff)
        self.assertEqual(user.role.name, 'Estudiante')

    def test_privileged_account_and_inactive_career(self):
        user = User.objects.get(ci='00007001-1A')
        user.is_staff = True
        user.save(update_fields=['is_staff'])
        self.assertEqual(self.register().status_code, 400)
        career = StudentCode.objects.get(code='00101').curriculum.career
        career.is_active = False
        career.save(update_fields=['is_active'])
        self.assertEqual(self.lookup(ci='00007001').status_code, 400)

    def test_seed_collision_rolls_back(self):
        StudentCode.objects.filter(code='00101').delete()
        User.objects.filter(ci='00007003').update(full_name='Otro registro ficticio')
        with self.assertRaises(CommandError):
            call_command('seed_pb_accounts')
        self.assertFalse(StudentCode.objects.filter(code='00101').exists())


class ConcurrentRegistrationTests(TransactionTestCase):
    @skipUnlessDBFeature('has_select_for_update')
    def test_two_attempts_one_password(self):
        call_command('seed_pb_accounts')
        barrier = Barrier(2)

        def attempt(password):
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                complete_registration('00007001', '00101', password)
                return True
            except ValidationError:
                return False
            finally:
                close_old_connections()

        passwords = ['Frase-Ficticia-01!', 'Frase-Ficticia-02!']
        with ThreadPoolExecutor(2) as pool:
            results = list(pool.map(attempt, passwords))
        self.assertEqual(sum(results), 1)
        self.assertTrue(User.objects.get(ci='00007001').check_password(passwords[results.index(True)]))
