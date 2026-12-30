import shutil
import unittest
from pathlib import Path
import hashlib
import uuid
from inspect_nitro_source import entrypoints, safe_relative, source_candidates, sha256_source


class SourceAuditTests(unittest.TestCase):
    def setUp(self):
        self.fixture = Path.cwd().resolve() / ("fixture-" + uuid.uuid4().hex)
        self.fixture.mkdir()
        self.root = self.fixture / "service"
        self.root.mkdir()
        (self.root / "scripts").mkdir()
        self.source = self.root / "scripts" / "agent-host.mjs"
        self.source.write_bytes(b"// fixture\n")

    def tearDown(self):
        fixture = self.fixture.resolve()
        if fixture.parent == Path.cwd().resolve() and fixture.name.startswith("fixture-"):
            shutil.rmtree(fixture)

    def test_only_source_paths_in_service_root(self):
        (self.root / "credentials.py").write_text("fixture")
        (self.root / ".env").write_text("fixture")
        (self.root / "settings.json").write_text("{}")
        self.assertEqual(entrypoints(self.root, [
            "node", "scripts/agent-host.mjs", str(self.source),
            "--token=fixture-only", "credentials.py", ".env", "settings.json",
            "../not-present.py"
        ]), ["scripts/agent-host.mjs"])

    def test_hash_and_no_non_source(self):
        self.assertEqual(sha256_source(self.root, "scripts/agent-host.mjs"),
                         hashlib.sha256(b"// fixture\n").hexdigest())
        self.assertEqual(sha256_source(self.root, "../missing.py"), "unavailable")

    def test_inventory_excludes_state_and_release_dirs(self):
        for name in ("data", "releases", "node_modules"):
            directory = self.root / "scripts" / name
            directory.mkdir()
            (directory / "ignored.js").write_text("fixture")
        self.assertEqual(source_candidates(self.root), ["scripts/agent-host.mjs"])

    def test_escape_and_missing_paths_rejected(self):
        self.assertIsNone(safe_relative(self.root, self.root / "../missing.py"))
        source = self.fixture / "external.py"
        source.write_text("fixture")
        self.assertIsNone(safe_relative(self.root, source))


if __name__ == "__main__":
    unittest.main()
