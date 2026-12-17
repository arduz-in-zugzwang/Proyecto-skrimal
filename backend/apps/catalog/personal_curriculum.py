"""Distribución de consulta por código; nunca modifica el catálogo compartido."""
import copy
import re
import unicodedata

from apps.academics.models import CourseEnrollment
from .services import get_curriculum_data


def course_display_order(course):
    """Orden visual por grupo, área y nombre; independiente de los swaps."""
    def normalize(value):
        return ''.join(char for char in unicodedata.normalize('NFD', value.lower())
                       if unicodedata.category(char) != 'Mn')

    area = normalize(course.get('area', {}).get('nombre', ''))
    name = normalize(course.get('nombre', ''))
    complementary = ('idiomas', 'materias complementarias', 'innovacion', 'emprendedurismo')
    technical = ('ciencias exactas', 'programacion', 'programacion y redes',
                 'redes y sistemas operativos', 'internet de las cosas')
    if area in complementary or any(word in name for word in
                                   ('english', 'comunicacion', 'liderazgo', 'etica',
                                    'innovacion y creatividad', 'analisis del entorno', 'emprendedurismo')):
        group = 2
    elif area in technical:
        group = 0
    else:
        group = 1
    return group, 0 if area == 'ciencias exactas' else 1, area, name, course['codigo'], course['id']


def period_position(name, start_date):
    text = name.upper()
    year = re.search(r'20\d{2}', text)
    year = int(year.group()) if year else start_date.year
    if 'VERANO' in text:
        offset = -0.5
    elif 'INVIERNO' in text:
        offset = 0.5
    elif 'SEGUNDO' in text or re.search(r'-(II|2)$', text):
        offset = 1
    elif 'PRIMERO' in text or re.search(r'-(I|1)$', text):
        offset = 0
    else:
        offset = 0 if start_date.month <= 6 else 1
    return year * 2 + offset


def distribute_curriculum(original, history):
    data = copy.deepcopy(original)
    for semester in data['semestres']:
        semester['materias'].sort(key=course_display_order)
    if not history:
        return data
    courses = {course['id']: course for semester in data['semestres'] for course in semester['materias']}
    positions = {course['id']: semester['numero'] for semester in data['semestres'] for course in semester['materias']}
    history = sorted((item for item in history if item['course'] in courses),
                     key=lambda item: (item['position'], item['start'], item['id']))
    if not history:
        return data
    regular = [item['position'] for item in history if item['position'].is_integer()]
    origin = min(regular) if regular else int(history[0]['position'] + 0.5)
    latest = {item['course']: item for item in history}
    fixed = set(latest)
    labels = {}
    destinations = {}
    for item in history:
        labels.setdefault(item['position'] - origin + 1, set()).add(item['period'])
    for course_id, item in latest.items():
        destination = item['position'] - origin + 1
        destinations[course_id] = destination
        labels.setdefault(destination, set()).add(item['period'])
        course = courses[course_id]
        course['ubicacion'] = 'real'
        course['periodos_cursados'] = list(dict.fromkeys(row['period'] for row in history if row['course'] == course_id))
    # Todas las ubicaciones reales se fijan antes de considerar intercambios.
    recommended = positions.copy()
    positions.update(destinations)
    edges = [(edge['materia_predecesora_id'], edge['materia_dependiente_id'])
             for edge in data['prerrequisitos']]
    swapped = set()
    for course_id in sorted(fixed, key=lambda pk: (destinations[pk], courses[pk]['codigo'], pk)):
        target, source = destinations[course_id], recommended[course_id]
        if target == source:
            continue
        candidates = sorted((pk for pk in courses if pk not in fixed and pk not in swapped and positions[pk] == target),
                            key=lambda pk: (courses[pk]['codigo'], pk))
        for candidate in candidates:
            proposed = {**positions, candidate: source}
            if all(proposed[before] < proposed[after] for before, after in edges
                   if candidate in (before, after)):
                positions[candidate] = source
                swapped.add(candidate)
                courses[candidate]['ubicacion'] = 'propuesta'
                break
    for course in courses.values():
        course.setdefault('ubicacion', 'recomendada')
    numbers = sorted(set(positions.values()) | set(recommended.values()) | set(labels))
    data['semestres'] = [
        {'id': index + 1, 'numero': number,
         'etiqueta': (' / '.join(sorted(labels[number])) if number in labels else
                      f'Semestre {number:g}'),
         'materias': sorted((courses[pk] for pk in courses if positions[pk] == number),
                            key=course_display_order)}
        for index, number in enumerate(numbers)
    ]
    data['personalizada'] = True
    data['referencia_inicio'] = ' / '.join(sorted({row['period'] for row in history if row['position'] == origin}))
    return data


def get_personal_curriculum(code):
    enrollments = CourseEnrollment.objects.filter(
        student_code=code, curriculum_course__semester__curriculum_id=code.curriculum_id,
    ).select_related('academic_period').order_by(
        'curriculum_course_id', '-academic_period__start_date', '-academic_period__end_date', '-pk',
    )
    rows = list(enrollments)
    status_by_course = {}
    for row in rows:
        status_by_course.setdefault(row.curriculum_course_id, {
            'valor': row.status,
            'origen': 'ultimo_intento_cronologico',
            'inscripcion_id': row.pk,
        })
    history = [{'id': row.pk, 'course': row.curriculum_course_id, 'period': row.academic_period.name,
                'position': float(period_position(row.academic_period.name, row.academic_period.start_date)),
                'start': row.academic_period.start_date}
               for row in rows]
    curriculum = get_curriculum_data(code.curriculum, status_by_course=status_by_course)
    return distribute_curriculum(curriculum, history)
