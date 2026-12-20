import unittest

from extraction import CODES, grounded_candidates


class CandidateValidation(unittest.TestCase):
    def test_schema_uses_twelve_distinct_codes(self):
        self.assertEqual(len(set(CODES)), 12)

    def test_limits_labels_and_rejects_invented_evidence(self):
        self.assertEqual(
            grounded_candidates("আমার রক্তপাত হচ্ছে।", {"signs": [
                {"code": "bleeding", "evidence": "রক্তপাত হচ্ছে"},
                {"code": "bleeding", "evidence": "রক্তপাত"},
                {"code": "headache", "evidence": "মাথা ব্যথা"},
                {"code": "diagnosis", "evidence": "রক্তপাত"},
            ]}),
            [{"code": "bleeding", "evidence": "রক্তপাত হচ্ছে"}],
        )

    def test_rejects_fields_outside_the_schema(self):
        with self.assertRaises(ValueError):
            grounded_candidates("রক্তপাত", {"signs": [], "urgency": "red"})


if __name__ == "__main__":
    unittest.main()
