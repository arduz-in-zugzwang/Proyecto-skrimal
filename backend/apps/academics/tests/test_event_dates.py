from datetime import date
from django.test import SimpleTestCase
from rest_framework.exceptions import ValidationError
from ..event_services import validate_event_dates


class EventDateValidationTests(SimpleTestCase):
    def setUp(self):
        self.state = {'minimum': date(2026, 12, 11), 'maximum': date(2026, 12, 20),
                      'partials': [{'number': 1, 'editable': False, 'date': None},
                                   {'number': 2, 'editable': True, 'date': date(2026, 12, 12)},
                                   {'number': 3, 'editable': True, 'date': None}]}

    def test_partial_save_and_period_boundary(self):
        validate_event_dates(self.state, {3: date(2026, 12, 20)})
        validate_event_dates(self.state, {2: date(2026, 12, 11)})

    def test_past_outside_period_and_recorded_partial_rejected(self):
        for change in ({3: date(2026, 12, 10)}, {3: date(2026, 12, 21)},
                       {1: date(2026, 12, 15)}):
            with self.subTest(change=change), self.assertRaises(ValidationError):
                validate_event_dates(self.state, change)

    def test_order_and_same_day_rejected(self):
        for day in (11, 12):
            with self.subTest(day=day), self.assertRaises(ValidationError):
                validate_event_dates(self.state, {3: date(2026, 12, day)})
