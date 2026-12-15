import json
import unittest
from import_telemetry import normalize

BASE = {"timestamp":"2026-12-14T09:41:00Z", "repo":"codex", "stage":"scan"}

class NormalizeTests(unittest.TestCase):
    def call(self, *rows):
        return json.loads(normalize([json.dumps(r).encode() for r in rows]))
    def test_normalize_and_drop_unlisted_fields(self):
        report = self.call({**BASE, "prompt":"do not export", "tokens":0}, {**BASE, "timestamp":"2026-12-14T16:41:01.250+07:00"})
        self.assertEqual(report, {"version":1, "events":[{"ms":0,"repo":"codex","stage":"scan","tokens":0},{"ms":1250,"repo":"codex","stage":"scan"}]})
    def test_reject_invalid_data(self):
        for row in [None, {}, {**BASE, "tokens":True}, {**BASE, "tokens":-1}, {**BASE, "stage":"upload"}, {**BASE, "model":"unknown"}, {**BASE, "timestamp":"private text"}, {**BASE, "timestamp":"2026-12-14T09:41:00"}]:
            with self.subTest(row=row), self.assertRaises(ValueError):
                self.call(row)
    def test_chronology(self):
        for ts in ["2026-12-13T09:41:00Z", "2026-12-15T09:41:00.001Z", "2026-12-14T09:40:59.999Z"]:
            with self.subTest(ts=ts), self.assertRaises(ValueError):
                self.call(BASE, {**BASE, "timestamp":ts})
    def test_untrusted_malformed_input(self):
        with self.assertRaisesRegex(ValueError, "^line 1: malformed JSON$"):
            normalize([b'not-json'])
        with self.assertRaises(ValueError):
            self.call()
    def test_event_cap(self):
        with self.assertRaisesRegex(ValueError, "5000"):
            self.call(*([BASE] * 5001))

if __name__ == "__main__":
    unittest.main()
