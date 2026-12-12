"""Cálculos de consulta sobre valores académicos ya cargados."""


def total_absences(grade):
    """Suma las faltas registradas en la calificación de un único intento."""
    partials = (grade.first_partial_absences, grade.second_partial_absences, grade.final_exam_absences)
    recorded = [value for value in partials if value is not None]
    return sum(recorded) if recorded else None


def calculate_grade_scenario(grades, mode, target=60):
    pending = grades.count(None)
    if not pending:
        raise ValueError('No hay parciales pendientes para simular.')
    recorded = sum(value for value in grades if value is not None)
    # 179 / 3 redondea a 60. Las tres notas son enteras.
    required = max(0, target * 3 - 1 - recorded)
    possible = required <= pending * 100
    base, remainder = divmod(required, pending)
    # Para un objetivo elegimos notas iguales cuando bastan para llegar a él.
    if mode == 'target':
        base = min(100, (required + pending - 1) // pending)
        remainder = 0
    values = []
    for value in grades:
        if value is None:
            if mode == 'maximum' or not possible:
                value = 100
            else:
                value = base + int(remainder > 0)
                remainder = max(0, remainder - 1)
        values.append(value)
    return {'values': values, 'average': (sum(values) + 1) // 3, 'possible': possible}
