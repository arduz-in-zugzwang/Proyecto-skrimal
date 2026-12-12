from datetime import date
from copy import deepcopy
from django.test import SimpleTestCase
from ..personal_curriculum import distribute_curriculum, period_position


class PersonalCurriculumTests(SimpleTestCase):
    def setUp(self):
        self.original = {'semestres': [
            {'numero': 1, 'materias': [{'id': 1, 'codigo': 'A'}]},
            {'numero': 2, 'materias': [{'id': 2, 'codigo': 'B'}]},
            {'numero': 3, 'materias': [{'id': 3, 'codigo': 'C'}]},
        ], 'prerrequisitos': []}

    def row(self, pk, course, name):
        return {'id': pk, 'course': course, 'period': name, 'start': date(2025, 2, 1),
                'position': float(period_position(name, date(2025, 2, 1)))}

    def positions(self, result):
        return {c['id']: s['numero'] for s in result['semestres'] for c in s['materias']}

    def test_no_history_and_original_preserved(self):
        before = deepcopy(self.original)
        self.assertEqual(distribute_curriculum(self.original, []), before)
        result = distribute_curriculum(self.original, [self.row(1, 2, '2025-I')])
        self.assertEqual(self.positions(result), {1: 2, 2: 1, 3: 3})
        self.assertEqual(self.original, before)

    def test_prerequisites_block_pending_swap_but_not_real_history(self):
        self.original['prerrequisitos'] = [{'materia_predecesora_id': 1, 'materia_dependiente_id': 2}]
        result = distribute_curriculum(self.original, [self.row(1, 2, '2025-I')])
        self.assertEqual(self.positions(result)[1], 1)
        self.assertEqual(self.positions(result)[2], 1)

    def test_elapsed_semesters_repeats_and_special_terms(self):
        rows = [self.row(1, 1, 'PRIMERO2025'), self.row(2, 2, '2025-Invierno'),
                self.row(3, 1, '2026-I')]
        result = distribute_curriculum(self.original, rows)
        positions = self.positions(result)
        self.assertEqual(positions[1], 3)
        self.assertEqual(positions[2], 1.5)
        course = next(c for s in result['semestres'] for c in s['materias'] if c['id'] == 1)
        self.assertEqual(course['periodos_cursados'], ['PRIMERO2025', '2026-I'])

    def test_period_aliases(self):
        self.assertEqual(period_position('SEGUNDO2026', date.today()), period_position('2026-II', date.today()))
