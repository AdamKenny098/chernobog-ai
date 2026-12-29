import datetime
import json
import unittest
from backup_evidence import validate


class EvidenceTest(unittest.TestCase):
    def test_exact_snapshot_binding_and_no_unknown_fields(self):
        at = "2026-12-29T01:00:00Z"
        snap = "a" * 64
        job = {"id": "homelab-backup", "lastRun": at, "nextRun": None, "outcome": "success",
               "coverage": ["core-state"], "snapshotId": snap, "snapshotAt": at,
               "coverageEvidence": {"snapshotId": snap, "evidenceId": "member-1", "method": "verified_membership",
                                    "datasets": ["core-state"]}, "recovery": None}
        receipt = {"version": 2, "observedAt": at, "jobs": [job]}
        now = datetime.datetime(2026, 12, 29, 2, tzinfo=datetime.timezone.utc)
        self.assertEqual(validate(json.dumps(receipt), now), receipt)
        recovery = {"snapshotId": snap, "isolated": True, "result": "passed", "checksumMatched": True,
                    "evidenceId": "restore-1", "verifiedAt": at, "backupRunAt": at, "datasets": ["core-state"]}
        job["recovery"] = recovery
        self.assertEqual(validate(json.dumps(receipt), now), receipt)
        for bad in ({"snapshotId": "b" * 64}, {"checksumMatched": False}, {"secret": "ignored"}):
            job["recovery"] = {**recovery, **bad}
            with self.assertRaises(ValueError):
                validate(json.dumps(receipt), now)
