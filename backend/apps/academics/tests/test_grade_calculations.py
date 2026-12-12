from unittest import TestCase

from ..grade_calculations import calculate_grade_scenario


class GradeCalculationTests(TestCase):
    def test_target_with_empty_partials_and_recorded_values(self):
        self.assertEqual(calculate_grade_scenario([None, None, None], 'target', 70),
                         {'values': [70, 70, 70], 'average': 70, 'possible': True})
        result = calculate_grade_scenario([80, None, None], 'target', 70)
        self.assertEqual(result['values'], [80, 65, 65])
        self.assertEqual(result['average'], 70)

    def test_unreachable_target_and_zero(self):
        self.assertFalse(calculate_grade_scenario([0, 0, None], 'target', 70)['possible'])
        self.assertEqual(calculate_grade_scenario([None] * 3, 'target', 0)['average'], 0)

    def test_minimum_balances_pending_and_preserves_recorded(self):
        grades = [80, None, None]
        result = calculate_grade_scenario(grades, 'minimum')
        self.assertEqual(result, {'values': [80, 50, 49], 'average': 60, 'possible': True})
        self.assertEqual(grades, [80, None, None])

    def test_maximum_and_impossible_minimum(self):
        self.assertEqual(calculate_grade_scenario([80, None, None], 'maximum')['average'], 93)
        self.assertEqual(calculate_grade_scenario([0, 0, None], 'minimum'),
                         {'values': [0, 0, 100], 'average': 33, 'possible': False})

    def test_empty_and_already_sufficient(self):
        self.assertEqual(calculate_grade_scenario([None] * 3, 'minimum')['average'], 60)
        self.assertEqual(calculate_grade_scenario([100, 100, None], 'minimum')['values'], [100, 100, 0])

    def test_complete_grades_cannot_be_simulated(self):
        with self.assertRaises(ValueError):
            calculate_grade_scenario([88, 88, 92], 'minimum')
