from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils.crypto import get_random_string

from apps.accounts.identifiers import canonical_ci
from apps.accounts.models import Role, StudentCode, User
from apps.accounts.services import STUDENT_ROLE
from apps.catalog.models import Career, Curriculum


# Datos sintéticos. El mismo número base con complemento representa otra persona.
STUDENTS = (
    ('00007001', '', 'Una carrera', ('00101',)),
    ('00007001', '1a', 'Dos carreras', ('00201', '00202')),
    ('00007003', '', 'Tres carreras', ('00301', '00302', '00303')),
    ('00007004', '', 'Registro previo', ('00401',)),
    ('00007005', '', 'Cuenta deshabilitada', ('00501',)),
    ('00007006', '2B', 'Código inactivo', ('00601', '00602')),
)
CAREERS = ('Sistemas', 'Industrial', 'Electrónica')


class Command(BaseCommand):
    help = 'Precarga estudiantes ficticios para probar PB-01 y PB-02.'

    @transaction.atomic
    def handle(self, *args, **options):
        role, _ = Role.objects.get_or_create(name=STUDENT_ROLE)
        plans = []
        for name in CAREERS:
            career, _ = Career.objects.get_or_create(name=f'Demo PB · {name}')
            plan, _ = Curriculum.objects.get_or_create(career=career, version=1,
                                                      defaults={'name': f'Plan demo · {name}'})
            plans.append(plan)

        for number, complement, scenario, codes in STUDENTS:
            ci = canonical_ci(number, complement)
            full_name = f'Estudiante ficticio · {scenario}'
            user = User.objects.select_for_update().filter(ci=ci).first()
            if user is None:
                user = User.objects.create_user(
                    ci=ci, full_name=full_name, role=role, is_active=scenario != 'Cuenta deshabilitada',
                    password=get_random_string(40) if scenario == 'Registro previo' else None,
                )
            elif (user.full_name != full_name or user.role_id != role.pk or user.is_staff
                  or user.is_superuser or user.groups.exists() or user.user_permissions.exists()):
                raise CommandError('Un CI de demostración ya está ocupado. Carga cancelada.')
            for code, plan in zip(codes, plans):
                record, _ = StudentCode.objects.get_or_create(
                    code=code, defaults={'user': user, 'curriculum': plan, 'is_active': code != '00602'},
                )
                if record.user_id != user.pk or record.curriculum_id != plan.pk:
                    raise CommandError('Un código de demostración ya está asignado. Carga cancelada.')
        self.stdout.write(self.style.SUCCESS('Precarga ficticia completada.'))
