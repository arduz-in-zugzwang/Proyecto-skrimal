"""Importación de notas oficiales enviadas por la extensión del navegador.

La extensión solo lee UPBnet y envía los datos; aquí se decide todo:
- que las notas sean de la persona dueña de la cuenta (nombre que muestra UPBnet);
- a cuál de sus códigos (carreras) pertenecen, comparando las materias con cada malla;
- que el preuniversitario (materias «PREPA …») no cuente;
- y se guardan en periodo_academico, inscripcion_materia y calificaciones.

Nunca se confía en la extensión: la importación vuelve a verificar todo antes de guardar.
"""
import re
import unicodedata
from datetime import date

from django.db import transaction
from rest_framework.exceptions import APIException, PermissionDenied

from apps.accounts.services import eligible_codes
from apps.catalog.models import CurriculumCourse

from .models import AcademicPeriod, CourseEnrollment, EnrollmentStatus, Grade

MIN_MATCH = 0.60       # % de materias leídas que deben estar en la malla
PASSING_GRADE = 60     # nota mínima de aprobación (documento de estructura, sección 9.3)
PREP_PREFIX = 'PREPA'  # el preuniversitario no es parte de ninguna carrera

# Gestión de UPBnet -> (sufijo del período, mes de inicio, mes de fin, orden en el año)
TERMS = {
    'VERANO': ('Verano', 1, 1, 0),
    'PRIMERO': ('I', 2, 6, 1),
    'INVIERNO': ('Invierno', 7, 7, 2),
    'SEGUNDO': ('II', 8, 12, 3),
}
TERM_PATTERN = re.compile(r'^(VERANO|PRIMERO|INVIERNO|SEGUNDO)(\d{4})$')

# Campo de la extensión -> campo del modelo Grade (calificaciones)
GRADE_FIELDS = {
    'n1p': 'first_partial_grade',
    'n2p': 'second_partial_grade',
    'npf': 'final_exam_grade',
    'nfinal': 'final_grade',
    'f1p': 'first_partial_absences',
    'f2p': 'second_partial_absences',
    'fpf': 'final_exam_absences',
}


class Conflict(APIException):
    status_code = 409
    default_detail = 'Las notas no corresponden a esta cuenta.'


def normalize(text):
    """'  Métodos   numéricos ' -> 'METODOS NUMERICOS'"""
    text = unicodedata.normalize('NFD', text or '')
    text = ''.join(char for char in text if unicodedata.category(char) != 'Mn')
    return ' '.join(text.upper().split())


def is_prep(name):
    return normalize(name).startswith(PREP_PREFIX)


def same_person(page_name, account_name):
    """Acepta 'Andrea Trujillo' para la cuenta 'Andrea Trujillo Antezana' (y al revés)."""
    page, account = set(normalize(page_name).split()), set(normalize(account_name).split())
    return len(page & account) >= 2 and (page <= account or account <= page)


def term_key(term):
    kind, year = TERM_PATTERN.match(term).groups()
    return int(year), TERMS[kind][3]


def period_for(term):
    """'SEGUNDO2026' -> período 'SEGUNDO2026', el mismo nombre que usa seed_academic_data.

    Si el período ya existe se usan sus fechas; solo si no existe se crea con fechas aproximadas.
    """
    kind, year = TERM_PATTERN.match(term).groups()
    _, first_month, last_month, _ = TERMS[kind]
    year = int(year)
    last_day = 31 if last_month in (1, 7, 12) else 30
    period, _ = AcademicPeriod.objects.get_or_create(
        name=f'{kind}{year}',
        defaults={'start_date': date(year, first_month, 1), 'end_date': date(year, last_month, last_day)},
    )
    return period


def read_names(terms):
    """Nombres leídos (normalizado -> como aparece en UPBnet), sin el preuniversitario."""
    names, prep = {}, set()
    for term in terms:
        for subject in term['materias']:
            if is_prep(subject['nombre']):
                prep.add(subject['nombre'])
            else:
                names[normalize(subject['nombre'])] = subject['nombre']
    return names, sorted(prep)


def curriculum_courses(code):
    """Materias de la malla del código: nombre normalizado -> CurriculumCourse."""
    items = CurriculumCourse.objects.filter(semester__curriculum=code.curriculum).select_related('course')
    return {normalize(item.course.name): item for item in items}


def verify(user, page_name, terms):
    """Dice si las notas son de la persona y en qué carreras (códigos) coinciden. No guarda nada."""
    names, prep = read_names(terms)
    total = len(names)
    same = same_person(page_name, user.full_name)

    careers = []
    for code in eligible_codes(user).order_by('code'):
        catalog = curriculum_courses(code)
        matches = len(names.keys() & catalog.keys())
        enough = total > 0 and matches / total >= MIN_MATCH
        if not same:
            reason = 'Las notas leídas son de otra persona.'
        elif not enough:
            reason = f'Solo {matches} de {total} materias están en esta malla. Estas notas no son de esta carrera.'
        else:
            reason = ''
        careers.append({
            'codigo': code.code,
            'carrera': code.curriculum.career.name,
            'coinciden': matches,
            'total': total,
            'permitida': same and enough,
            'motivo': reason,
            'fuera_de_malla': sorted(names[name] for name in names.keys() - catalog.keys()),
        })

    allowed = sorted((c for c in careers if c['permitida']), key=lambda c: -c['coinciden'])
    tie = len(allowed) > 1 and allowed[0]['coinciden'] == allowed[1]['coinciden']
    return {
        'mismo_estudiante': same,
        'motivo': '' if same else (
            f'UPBnet muestra a «{page_name}», pero tu cuenta de SKRIMAL es de «{user.full_name}». '
            'Solo puedes importar tus propias notas.'
        ),
        'carreras': careers,
        'sugerida': allowed[0]['codigo'] if allowed and not tie else None,
        'ignoradas': prep,
    }


def status_for(final_grade):
    if final_grade is None:
        return EnrollmentStatus.TAKEN
    return EnrollmentStatus.PASSED if final_grade >= PASSING_GRADE else EnrollmentStatus.FAILED


def save_subject(code, item, period, subject):
    enrollment = CourseEnrollment.objects.filter(
        student_code=code, curriculum_course=item, academic_period=period).first()
    if enrollment is None:
        attempts = CourseEnrollment.objects.filter(student_code=code, curriculum_course=item).count()
        enrollment = CourseEnrollment.objects.create(
            student_code=code, curriculum_course=item, academic_period=period, attempt_number=attempts + 1,
            status=status_for(subject.get('nfinal')))
    else:
        enrollment.status = status_for(subject.get('nfinal'))
        enrollment.save(update_fields=['status'])
    # Solo se actualizan los campos que llegaron; los demás se conservan.
    values = {field: subject[key] for key, field in GRADE_FIELDS.items() if key in subject}
    Grade.objects.update_or_create(enrollment=enrollment, defaults=values)


@transaction.atomic
def import_grades(user, code_value, page_name, terms):
    """Guarda las notas en el código elegido después de verificarlas otra vez."""
    from apps.audit.models import AuditAction
    from apps.audit.services import record_action

    code = eligible_codes(user).filter(code=code_value).first()
    if code is None:
        raise PermissionDenied('Ese código de estudiante no pertenece a tu cuenta.')
    result = verify(user, page_name, terms)
    if not result['mismo_estudiante']:
        raise Conflict(result['motivo'])
    career = next(c for c in result['carreras'] if c['codigo'] == code.code)
    if not career['permitida']:
        raise Conflict(career['motivo'])

    catalog = curriculum_courses(code)
    imported, not_found = 0, set()
    for term in sorted(terms, key=lambda t: term_key(t['gestion'])):  # en orden, para numerar los intentos
        period = None
        for subject in term['materias']:
            if is_prep(subject['nombre']):
                continue
            item = catalog.get(normalize(subject['nombre']))
            if item is None:
                not_found.add(subject['nombre'])
                continue
            period = period or period_for(term['gestion'])
            save_subject(code, item, period, subject)
            imported += 1

    record_action(user, code, AuditAction.SYNCED, source='extension',
                  changes={'materias_importadas': (None, imported)})
    return {'importadas': imported, 'no_encontradas': sorted(not_found), 'ignoradas': result['ignoradas']}
