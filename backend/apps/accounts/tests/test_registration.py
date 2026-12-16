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
from apps.catalog.models import Career, Curriculum


class SeedAccountsTests(TestCase):
    def test_creates_fixed_plans_and_assigns_ia_codes(self):
        other_career = Career.objects.create(name='Otra carrera ficticia')
        Curriculum.objects.create(pk=1000, career=other_career, name='Otra malla')

        call_command('seed_pb_accounts')

        self.assertEqual(
            list(Curriculum.objects.filter(pk__in=(1, 2, 3)).order_by('pk').values_list(
                'pk', 'career__name', 'name', 'version',
            )),
            [
                (1, 'Plan demo \u00b7 Sistemas', 'Plan demo \u00b7 Sistemas', 1),
                (2, 'Plan demo \u00b7 IA', 'Plan demo \u00b7 Inteligencia Artificial', 1),
                (3, 'Plan demo \u00b7 Electr\u00f3nica', 'Plan demo \u00b7 Electr\u00f3nica', 1),
            ],
        )
        self.assertEqual(
            list(StudentCode.objects.filter(curriculum_id=2).order_by('code').values_list('code', 'is_active')),
            [('00202', True), ('00302', True), ('00602', False)],
        )
        auto_plan = Curriculum.objects.create(career=other_career, name='Otra versión', version=2)
        self.assertGreater(auto_plan.pk, 1000)

    def test_updates_career_names_to_match_demo_seed(self):
        old_names = (
            'Demo PB \u00b7 Sistemas', 'DEMO PB \u00b7 IA', 'Demo PB \u00b7 Electr\u00f3nica',
        )
        old_plans = (
            '1 - Demo PB \u00b7 Sistemas', '2 - DEMO PB \u00b7 IA', '3 - Demo PB \u00b7 Electr\u00f3nica',
        )
        for plan_id, (career_name, plan_name) in enumerate(zip(old_names, old_plans), start=1):
            career = Career.objects.create(name=career_name)
            Curriculum.objects.create(pk=plan_id, career=career, name=plan_name, version=1)

        call_command('seed_pb_accounts')

        self.assertEqual(
            list(Career.objects.order_by('pk').values_list('name', flat=True)),
            ['Plan demo \u00b7 Sistemas', 'Plan demo \u00b7 IA', 'Plan demo \u00b7 Electr\u00f3nica'],
        )
        self.assertEqual(
            list(Curriculum.objects.order_by('pk').values_list('name', flat=True)),
            list(old_plans),
        )

    def test_rejects_occupied_plan_and_rolls_back_earlier_rows(self):
        other_career = Career.objects.create(name='Otra carrera ficticia')
        Curriculum.objects.create(pk=2, career=other_career, name='Malla existente', version=2)

        with self.assertRaises(CommandError):
            call_command('seed_pb_accounts')

        self.assertEqual(list(Curriculum.objects.values_list('pk', 'career_id')), [(2, other_career.pk)])
        self.assertEqual(Career.objects.count(), 1)
        self.assertFalse(User.objects.exists())
        self.assertFalse(StudentCode.objects.exists())

    def test_rejects_demo_plan_at_different_id(self):
        career = Career.objects.create(name='Demo PB \u00b7 Inteligencia Artificial')
        Curriculum.objects.create(pk=9, career=career, name='Plan demo \u00b7 Inteligencia Artificial')

        with self.assertRaisesMessage(CommandError, 'ya existe con otro ID'):
            call_command('seed_pb_accounts')

        self.assertEqual(list(Curriculum.objects.values_list('pk', flat=True)), [9])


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
        User.objects.filter(pk=user.pk).update(is_active=False)
        StudentCode.objects.filter(user=user, code='00201').update(is_active=False)
        code_rows = list(StudentCode.objects.order_by('pk').values_list(
            'pk', 'code', 'user_id', 'curriculum_id', 'is_active',
        ))
        call_command('seed_pb_accounts', verbosity=0)
        user.refresh_from_db()
        self.assertTrue(user.check_password(self.payload['password']))
        self.assertEqual(user.password, before)
        self.assertFalse(user.is_active)
        self.assertEqual(list(StudentCode.objects.order_by('pk').values_list(
            'pk', 'code', 'user_id', 'curriculum_id', 'is_active',
        )), code_rows)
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
