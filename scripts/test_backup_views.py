"""Offline regression tests. Run with python3 -m unittest discover -s scripts."""

import unittest
from unittest.mock import patch

import backup_views as backup


class RecoveryTest(unittest.TestCase):
    feed = {"P3": {"postUrl": "post/3.html", "postTitle": "Example"}}

    def run_backup(self, previous, *samples):
        with patch("builtins.print"), patch.object(backup, "read_counter", side_effect=samples) as read, \
             patch.object(backup.time, "sleep") as sleep:
            result, failures = backup.collect(self.feed, {"post-3": previous}, "today")
            self.assertFalse(failures)
            self.assertEqual(read.call_count, len(samples))
            self.assertEqual(sleep.call_count, len(samples) - 1)
            return result["post-3"]

    def test_migration_and_multiple_resets(self):
        row = {"views": 100, "observed": 1, "status": "decreased"}
        for readings, total, base, resets in [
            ([0, 0, 0], 100, 100, 1),
            ([0], 100, 100, 1),
            ([3], 103, 100, 1),
            ([3], 103, 100, 1),
            ([110], 210, 100, 1),
            ([0, 1, 2], 212, 210, 2),
            ([4], 214, 210, 2),
        ]:
            row = self.run_backup(row, *readings)
            self.assertEqual((row["views"], row["offset"], row["reset_count"]), (total, base, resets))

    def test_new_views_before_first_check(self):
        row = self.run_backup({"views": 100}, 3, 3, 3)
        self.assertEqual((row["views"], row["offset"]), (103, 100))

    def test_transient_and_inconsistent_readings(self):
        row = self.run_backup({"views": 100}, 0, 0, 101)
        self.assertEqual((row["views"], row["offset"]), (101, 0))
        row = self.run_backup(row, 3, 2)
        self.assertEqual((row["views"], row["offset"], row["status"]), (101, 0, "pending"))
        row = self.run_backup(row, 101)
        self.assertEqual((row["views"], row["reset_count"]), (101, 0))

    def test_failure_during_confirmation(self):
        with self.assertRaises(RuntimeError):
            self.run_backup({"views": 100}, 0, OSError("offline"))

    def test_bad_history(self):
        for row in ({"views": 10, "offset": 11}, {"views": True}, {"views": 10, "offset": -1}):
            with self.assertRaises(ValueError):
                backup.validate_snapshot({"site": backup.SITE, "schema": 2, "posts": {"post-3": row}})


if __name__ == "__main__":
    unittest.main()
