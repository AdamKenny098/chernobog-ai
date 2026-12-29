import json
import unittest
import os
import shutil
import uuid
from pathlib import Path
from prepare_install_review import prepare, HELPERS, UNITS, REVIEW


class PrepareReviewTest(unittest.TestCase):
    def test_exact_review_bundle_has_no_activated_units_or_policy(self):
        source = Path(__file__).resolve().parent
        # Windows sandbox ACL behavior for tempfile mode 0700 differs from Linux.
        # Use a unique checked directory inside the writable test checkout.
        output = source / ("review-fixture-" + uuid.uuid4().hex)
        output.mkdir(mode=0o700 if os.name == "posix" else 0o777)
        try:
            manifest = prepare(source, output)
            self.assertEqual(len(manifest), len(HELPERS) + len(UNITS) + len(REVIEW))
            self.assertTrue(json.loads(Path(output, "review-manifest.json").read_text())["reviewOnly"])
            self.assertTrue(all(entry["proposedPath"] is None for entry in manifest if entry["file"].startswith("review-only/")))
            self.assertTrue(all(len(entry["sha256"]) == 64 for entry in manifest))
        finally:
            if output.resolve().parent == source and output.name.startswith("review-fixture-"):
                shutil.rmtree(output)
