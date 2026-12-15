from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.db.models import Q
from django.utils.crypto import get_random_string

from apps.accounts.identifiers import canonical_ci
from apps.accounts.models import Role, StudentCode, User
from apps.accounts.services import STUDENT_ROLE
from apps.catalog.models import Career, Curriculum


# Datos sintéticos. El mismo número base con complemento representa otra persona.
STUDENTS = (
    ('00007001', '', 'Una carrera', (('00101', 1),)),
    ('00007001', '1a', 'Dos carreras', (('00201', 1), ('00202', 2))),
    ('00007003', '', 'Tres carreras', (('00301', 1), ('00302', 2), ('00303', 3))),
    ('00007004', '', 'Registro previo', (('00401', 1),)),
    ('00007005', '', 'Cuenta deshabilitada', (('00501', 1),)),
    ('00007006', '2B', 'Código inactivo', (('00601', 1), ('00602', 2))),
)
PLAN_NAMES = {1: 'Sistemas', 2: 'Inteligencia Artificial', 3: 'Electr\u00f3nica'}
PLAN_PDFS = {
    1: 'Cartilla Ingeniería de Sistemas Computacionales 2025.pdf',
    2: 'Cartilla Ingeniería de Inteligencia Artificial 2025.pdf',
    3: 'Cartilla Ingeniería Electromecánica 2025.pdf',
}
PLAN_VERSION = 1
CAREER_NAMES = {
    1: 'Plan demo \u00b7 Sistemas',
    2: 'Plan demo \u00b7 IA',
    3: 'Plan demo \u00b7 Electr\u00f3nica',
}


def prepare_plans():
    if connection.vendor == 'postgresql':
        # Serializa la reserva de IDs y el ajuste de secuencia con otras inserciones.
        with connection.cursor() as cursor:
            cursor.execute('LOCK TABLE malla_curricular IN SHARE ROW EXCLUSIVE MODE')

    plans = {}
    inserted = False
    # Detecta los planes demo duplicados antes de crear cualquier fila.
    for plan_id, name in PLAN_NAMES.items():
        career_name = CAREER_NAMES[plan_id]
        plan_name = f'Plan demo \u00b7 {name}'
        duplicate = Curriculum.objects.filter(version=PLAN_VERSION).filter(
            Q(career__name=career_name) | Q(name=plan_name),
        ).exclude(pk=plan_id).first()
        if duplicate is not None:
            raise CommandError(f'La malla {plan_name} ya existe con otro ID. Carga cancelada.')

    for plan_id, name in PLAN_NAMES.items():
        career_name = CAREER_NAMES[plan_id]
        plan_name = f'Plan demo \u00b7 {name}'
        pdf_path = f'mallas/{PLAN_PDFS[plan_id]}'
        plan = Curriculum.objects.select_related('career').filter(pk=plan_id).first()
        if plan is None:
            career, _ = Career.objects.get_or_create(name=career_name)
            plan = Curriculum.objects.create(
                pk=plan_id, career=career, name=plan_name, pdf=pdf_path, version=PLAN_VERSION,
            )
            inserted = True
        elif plan.version != PLAN_VERSION:
            raise CommandError(
                f"La malla con ID {plan_id} debe tener version {PLAN_VERSION}; "
                f"version actual: {plan.version}. Carga cancelada."
            )
        elif plan.career.name != career_name:
            conflicting_career = Career.objects.filter(name=career_name).exclude(pk=plan.career_id).first()
            if conflicting_career is not None:
                raise CommandError(f"Ya existe la carrera {career_name} con otro ID. Carga cancelada.")
            plan.career.name = career_name
            plan.career.save(update_fields=('name',))
        plans[plan_id] = plan

    if inserted and connection.vendor == 'postgresql':
        highest_id = Curriculum.objects.order_by('-pk').values_list('pk', flat=True).first()
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_get_serial_sequence('malla_curricular', 'id_malla')")
            sequence, = cursor.fetchone()
            if sequence is None:
                raise CommandError('La malla curricular no tiene una secuencia asociada. Carga cancelada.')
            # PostgreSQL devuelve el nombre de secuencia cualificado y escapado.
            cursor.execute(f'SELECT last_value, is_called FROM {sequence}')
            last_value, is_called = cursor.fetchone()
            if last_value + int(is_called) <= highest_id:
                # RESTART es transaccional y conserva las secuencias que ya van por delante.
                cursor.execute(f'ALTER SEQUENCE {sequence} RESTART WITH {highest_id + 1}')
    return plans


class Command(BaseCommand):
    help = 'Precarga estudiantes ficticios para probar PB-01 y PB-02.'

    @transaction.atomic
    def handle(self, *args, **options):
        plans = prepare_plans()
        role, _ = Role.objects.get_or_create(name=STUDENT_ROLE)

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
            for code, plan_id in codes:
                record, _ = StudentCode.objects.get_or_create(
                    code=code, defaults={'user': user, 'curriculum': plans[plan_id], 'is_active': code != '00602'},
                )
                if record.user_id != user.pk or record.curriculum_id != plan_id:
                    raise CommandError('Un código de demostración ya está asignado. Carga cancelada.')
        self.stdout.write(self.style.SUCCESS('Precarga ficticia completada.'))
