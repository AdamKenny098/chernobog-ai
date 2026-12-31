import hashlib
import shutil
import unittest
from pathlib import Path
from uuid import uuid4
from contextlib import contextmanager
from inspect_remaining_boundary import runtime_graph, overseer_candidates, read_source


@contextmanager
def fixture_directory():
    # Default mkdir avoids the Windows sandbox's temporary-directory ACL issue.
    parent = Path.cwd().resolve()
    root = parent / ("genesis-source-fixture-" + uuid4().hex)
    root.mkdir()
    try:
        yield root
    finally:
        if root.resolve().parent == parent and root.name.startswith("genesis-source-fixture-"):
            shutil.rmtree(root)


class FixtureTests(unittest.TestCase):
    def test_graph_is_bounded_and_stays_inside_runtime(self):
        with fixture_directory() as root:
            (root / "runtime").mkdir()
            host = b'import {x} from "./agent-tool-policy.mjs"; import "../private.mjs";'
            policy = b'export const x = 1;'
            (root / "runtime/agent-host.mjs").write_bytes(host)
            (root / "runtime/agent-tool-policy.mjs").write_bytes(policy)
            (root / "private.mjs").write_text("private")
            rows, limited = runtime_graph(root)
            self.assertFalse(limited)
            self.assertEqual(dict(rows), {
                "runtime/agent-host.mjs": hashlib.sha256(host).hexdigest(),
                "runtime/agent-tool-policy.mjs": hashlib.sha256(policy).hexdigest(),
            })

    def test_overseer_only_source_candidates_and_hashes(self):
        with fixture_directory() as root:
            (root / "lib").mkdir()
            (root / "lib/authority.ts").write_text("fixture")
            (root / "lib/secret-token.ts").write_text("do not include")
            rows, limited = overseer_candidates(root, b"lib/secret-token.ts\0lib/authority.ts\0state/task.json\0lib/unrelated.ts\0")
            self.assertFalse(limited)
            self.assertEqual([name for name, _ in rows], ["lib/authority.ts"])
            self.assertIsNone(read_source(root, "../outside.ts"))


if __name__ == "__main__":
    unittest.main()
