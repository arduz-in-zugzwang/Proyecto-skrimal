"""Pone faltas de prueba en las materias en curso del código 00101 para ver las alertas de inasistencias.

Requiere haber corrido antes mock/preparar_rendimiento_demo.py.
Deja una materia "próxima al límite", una "en el límite" y una "superada" (límite = una falta por crédito).

Uso, desde la raíz del proyecto:
  python backend\\manage.py shell -c "exec(open('mock/preparar_faltas_demo.py', encoding='utf-8').read())"

Se puede correr varias veces. Solo para la base local de desarrollo.
"""
from apps.academics.models import CourseEnrollment, EnrollmentStatus, Grade

en_curso = list(CourseEnrollment.objects.filter(student_code__code='00101', status=EnrollmentStatus.TAKEN)
                .select_related('curriculum_course__course').order_by('pk')[:3])
if len(en_curso) < 3:
    raise SystemExit('Primero corre: mock/preparar_rendimiento_demo.py')

for inscripcion, extra in zip(en_curso, (-1, 0, 2)):   # próximo, alcanzado, superado
    limite = inscripcion.curriculum_course.course.credits
    total = max(0, limite + extra)
    primero = total // 2
    Grade.objects.update_or_create(enrollment=inscripcion, defaults={
        'first_partial_absences': primero, 'second_partial_absences': total - primero})
    print(f'{inscripcion.curriculum_course.course.name}: {total} faltas (límite {limite})')
