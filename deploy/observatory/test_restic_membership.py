import json
import unittest
from restic_membership import project


class MembershipTest(unittest.TestCase):
    def test_exact_snapshot_expected_files_without_names(self):
        snap = "a" * 64
        mapping = {"snapshotId": snap, "datasets": {"core-state": ["/private/fixture.db", "/private/missing.db"]}}
        listing = [json.dumps({"struct_type": "snapshot", "id": snap}),
                   json.dumps({"struct_type": "node", "path": "/private/fixture.db", "type": "file"}),
                   json.dumps({"struct_type": "node", "path": "/private/missing.db", "type": "dir"})]
        result = project(mapping, listing)
        self.assertEqual(result["datasets"][0]["matched"], 1)
        self.assertFalse(result["datasets"][0]["allExpectedFilesPresent"])
        self.assertNotIn("/private", json.dumps(result))
        with self.assertRaises(ValueError):
            project(mapping, listing[1:])
        with self.assertRaises(ValueError):
            project({**mapping, "snapshotId": "b" * 64}, listing)
