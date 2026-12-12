"""Carga notas de prueba para ver "Mi trayectoria" (PB-10) en la base local.

Requiere haber corrido antes seed_pb_accounts y seed_academic_data.
Los periodos se crean aquí si no existen (normalmente los crea la importación de la extensión).
Usa el estudiante ficticio con código 00101 (Sistemas) y le pone:
  - semestres 1 a 3 de la malla con nota final (una materia reprobada y luego aprobada);
  - el semestre 4 en curso (con parciales, sin nota final).

Uso, desde la raíz del proyecto:
  python backend\\manage.py shell -c "exec(open('mock/preparar_rendimiento_demo.py', encoding='utf-8').read())"

Se puede correr varias veces: no duplica nada. Solo para la base local de desarrollo.
"""
from apps.academics.models import AcademicPeriod, CourseEnrollment, EnrollmentStatus, Grade
from apps.accounts.models import StudentCode
from apps.catalog.models import CurriculumCourse

CODIGO = '00101'
NOTAS = (  # una nota final por materia, en el orden de la malla de cada semestre
    (1, 'PRIMERO2025', (88, 92, 75, 81, 95, 90, 86)),
    (2, 'SEGUNDO2025', (79, 84, 70, 91, 88, 77, 93)),
    (3, 'PRIMERO2026', (85, 72, 90, 87, 94, 81, 89)),
)

from datetime import date

codigo = StudentCode.objects.get(code=CODIGO)
FECHAS = {'PRIMERO2025': ('2025-02-03', '2025-06-30'), 'SEGUNDO2025': ('2025-07-14', '2025-12-12'),
          'PRIMERO2026': ('2026-02-02', '2026-06-30'), 'SEGUNDO2026': ('2026-07-13', '2026-12-11')}
periodos = {nombre: AcademicPeriod.objects.get_or_create(name=nombre, defaults={
    'start_date': date.fromisoformat(inicio), 'end_date': date.fromisoformat(fin)})[0]
    for nombre, (inicio, fin) in FECHAS.items()}
if not CurriculumCourse.objects.filter(semester__curriculum=codigo.curriculum).exists():
    raise SystemExit('Primero corre: python backend\\manage.py seed_academic_data')


def materias(semestre):
    return list(CurriculumCourse.objects.filter(
        semester__curriculum=codigo.curriculum, semester__number=semestre).order_by('course__code'))


def inscribir(materia, periodo, intento, estado, **notas):
    inscripcion, _ = CourseEnrollment.objects.get_or_create(
        student_code=codigo, curriculum_course=materia, attempt_number=intento,
        defaults={'academic_period': periodos[periodo], 'status': estado})
    Grade.objects.update_or_create(enrollment=inscripcion, defaults=notas)


for semestre, periodo, notas in NOTAS:
    for materia, nota in zip(materias(semestre), notas):
        if semestre == 2 and nota == 70:  # reprobó primero y aprobó en el segundo intento
            inscribir(materia, periodo, 1, EnrollmentStatus.FAILED, final_grade=45)
            inscribir(materia, 'PRIMERO2026', 2, EnrollmentStatus.PASSED, final_grade=nota)
        else:
            inscribir(materia, periodo, 1, EnrollmentStatus.PASSED, final_grade=nota)

for materia in materias(4):
    inscribir(materia, 'SEGUNDO2026', 1, EnrollmentStatus.TAKEN, first_partial_grade=80)

print(f'Notas de prueba listas para el código {CODIGO}.')
