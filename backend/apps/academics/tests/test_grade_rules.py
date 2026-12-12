from unittest import TestCase
from ..grade_rules import is_transferred


class TransferRuleTests(TestCase):
    def test_only_final_grade_is_transfer(self):
        self.assertTrue(is_transferred(None, None, None, 80))
        self.assertTrue(is_transferred(None, None, None, 0))
        self.assertFalse(is_transferred(None, None, None, None))
        self.assertFalse(is_transferred(0, None, None, 80))
