import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch

import foundry


def fixture(directory, code, payload):
    directory.mkdir()
    apk = f"chernobog-mobile-{code}.apk"
    (directory / apk).write_bytes(payload)
    foundry.write_json(directory / "latest.json", {
        "file": apk, "versionCode": code, "versionName": "3.3.0", "sha256": foundry.digest(directory / apk),
    })


class FoundryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        scripts = Path(__file__).resolve().parents[2] / "mobile/android-companion/scripts"
        installed_helpers = patch.object(foundry, "SCRIPTS", scripts)
        installed_helpers.start()
        self.addCleanup(installed_helpers.stop)
        self.ota = self.root / "ota"
        self.stage = self.root / "stage"
        fixture(self.ota, 14, b"old APK fixture")
        fixture(self.stage, 15, b"new APK fixture")
        tools = self.root / "sdk/build-tools/test"
        tools.mkdir(parents=True)
        for name in ("apksigner", "aapt", "zipalign"):
            tool = tools / name
            tool.write_text("#!/bin/sh\nprintf 'Signer #1 certificate SHA-256 digest: fixture\\n'\n")
            tool.chmod(0o700)
        self.signer = tools / "apksigner"
        self.state = self.root / "state"
        self.state.mkdir()
        self.worker = foundry.Foundry.__new__(foundry.Foundry)
        self.worker.ota = self.ota
        self.worker.state = self.state
        self.worker.tools = tools
        self.worker.config = {"version_floor": 16, "issue": 100}
        self.worker.env = dict(os.environ, ANDROID_HOME=str(self.root / "sdk"), ANDROID_BUILD_TOOLS="test")
        self.worker.jobs = self.state / "jobs"
        self.worker.jobs.mkdir()

    def comment(self):
        return dict(id=503, user={"id": foundry.OWNER_ID}, author_association="OWNER",
                    created_at="2026-12-18T00:00:02Z", updated_at="2026-12-18T00:00:02Z",
                    body=f"/foundry production {'a' * 40} 3.3.0")

    def serve(self):
        handler = functools.partial(SimpleHTTPRequestHandler, directory=self.ota)
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return f"http://127.0.0.1:{server.server_port}"

    def test_owner_authentication_and_command_validation(self):
        cutoff = "2026-12-18T00:00:01Z"
        comment = self.comment()
        self.assertEqual(foundry.parse_comment(comment, cutoff)["mode"], "production")
        for key, value in {
            "user": {"id": 1001, "login": "AdamKenny098"}, "author_association": "COLLABORATOR",
            "performed_via_github_app": {"id": 44}, "updated_at": "2026-12-18T00:00:03Z",
            "body": "/foundry production refs/pull/55/head 3.3.0",
        }.items():
            with self.subTest(key=key):
                self.assertIsNone(foundry.parse_comment({**comment, key: value}, cutoff))
        self.assertIsNone(foundry.parse_comment(comment, comment["created_at"]))

    def test_poll_requires_locked_issue_and_deduplicates_repeated_comments(self):
        foundry.write_json(self.state / "installed.json", {"after": "2026-12-18T00:00:01Z"})
        with patch.object(foundry, "github_json", return_value=({"locked": False}, False)):
            with self.assertRaisesRegex(ValueError, "locked issue"):
                self.worker.poll()
        responses = [({"locked": True}, False), ([self.comment()], False)] * 2
        with patch.object(foundry, "github_json", side_effect=responses), patch.object(self.worker, "build") as build:
            self.worker.poll()
            self.worker.poll()
            build.assert_called_once()
        self.assertEqual(foundry.read_json(self.worker.jobs / "503/receipt.json")["result"], "passed")

    def test_codes_increase_past_device_inventory_and_reserved_codes(self):
        with patch.object(foundry, "package", return_value=(18, "3.3.0")):
            live = foundry.release(self.ota)
            self.assertEqual(self.worker.allocate(live), 19)
            self.assertEqual(self.worker.allocate(live), 20)
        foundry.write_json(self.state / "version.json", {"allocated": foundry.MAX_VERSION_CODE})
        with patch.object(foundry, "package", return_value=(18, "3.3.0")):
            with self.assertRaisesRegex(ValueError, "exhausted"):
                self.worker.allocate(live)

    def test_manifest_validation_rejects_bad_codes_paths_and_hashes(self):
        original = foundry.release(self.stage)
        for key, value in {
            "versionCode": True, "file": "../escape.apk", "versionName": "3.3.0\n", "sha256": "0" * 64
        }.items():
            with self.subTest(key=key):
                foundry.write_json(self.stage / "latest.json", {**original, key: value})
                with self.assertRaises(ValueError):
                    foundry.release(self.stage)

    def test_publication_serves_exact_apk_and_withdrawal_preserves_it(self):
        base = self.serve()
        before = foundry.digest(self.ota / "latest.json")
        self.worker.promote("publish", self.stage, self.ota, before, base)
        foundry.verify_http(base, self.ota)
        self.assertEqual(foundry.release(self.ota)["versionCode"], 15)
        with self.assertRaises(subprocess.CalledProcessError):
            self.worker.promote("rollback", self.stage, self.ota, before, base)
        self.worker.promote("rollback", self.stage, self.ota, foundry.digest(self.stage / "latest.json"), base)
        foundry.verify_http(base, self.ota)
        self.assertEqual(foundry.digest(self.ota / "latest.json"), before)
        self.assertTrue((self.ota / "chernobog-mobile-15.apk").is_file())

    def test_failed_checks_preserve_live_release_and_cannot_replay(self):
        before = foundry.digest(self.ota / "latest.json")
        with patch.object(self.worker, "build", side_effect=subprocess.CalledProcessError(1, ["gradlew"])) as build:
            self.worker.process(20, {"mode": "production"})
            self.worker.process(20, {"mode": "production"})
            build.assert_called_once()
        self.assertEqual(foundry.read_json(self.worker.jobs / "20/receipt.json")["result"], "failed")
        self.assertEqual(foundry.digest(self.ota / "latest.json"), before)
        self.signer.write_text(
            "#!/bin/sh\ncase \"$3\" in */stage/*) cert=other;; *) cert=fixture;; esac\n"
            "printf 'Signer #1 certificate SHA-256 digest: %s\\n' \"$cert\"\n"
        )
        with self.assertRaises(subprocess.CalledProcessError):
            self.worker.promote("publish", self.stage, self.ota, before)
        self.assertEqual(foundry.digest(self.ota / "latest.json"), before)

    def test_unavailable_apk_cannot_switch_live_manifest_and_next_code_can_retry(self):
        before = foundry.digest(self.ota / "latest.json")
        with self.assertRaises(subprocess.CalledProcessError):
            self.worker.promote("publish", self.stage, self.ota, before, self.serve() + "/missing")
        self.assertEqual(foundry.digest(self.ota / "latest.json"), before)
        next_stage = self.root / "retry"
        fixture(next_stage, 16, b"retry APK fixture")
        self.worker.promote("publish", next_stage, self.ota, before)
        self.assertEqual(foundry.release(self.ota)["versionCode"], 16)

    def test_isolated_rehearsal_preserves_production(self):
        before = foundry.digest(self.ota / "latest.json")
        self.worker.rehearse(self.stage, before, self.root)
        self.assertEqual(foundry.digest(self.ota / "latest.json"), before)
        self.assertFalse((self.ota / "chernobog-mobile-15.apk").exists())


if __name__ == "__main__":
    unittest.main()
