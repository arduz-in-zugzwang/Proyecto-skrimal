"""Límite de inasistencias según el Reglamento Estudiantil de la UPB.

"Solo se permite el equivalente de una falta de asistencia por crédito académico de la materia."
Estas reglas solo informan: nunca cambian notas ni el estado académico.
El frontend usa la misma regla en features/curriculum/utils/absences.ts.
"""
NORMAL = 'normal'
NEAR = 'proximo'        # queda una sola falta antes del límite
REACHED = 'alcanzado'   # llegó exactamente al límite
EXCEEDED = 'superado'   # pasó el límite


def absence_limit(credits):
    """Faltas permitidas: una por crédito. Las materias sin créditos no tienen límite (None)."""
    return credits if credits and credits > 0 else None


def absence_status(total, limit):
    """Estado de las faltas acumuladas frente al límite, o None si no se puede evaluar."""
    if total is None or limit is None:
        return None
    if total > limit:
        return EXCEEDED
    if total == limit:
        return REACHED
    if total > 0 and total == limit - 1:
        return NEAR
    return NORMAL
