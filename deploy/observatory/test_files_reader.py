import os
import base64
import sys
import tempfile
import unittest
from pathlib import Path
from files_reader import ManagedReader, validate, valid_component


class FilePolicyTest(unittest.TestCase):
    def test_components_and_actions(self):
        validate("list", [])
        validate("preview", ["Documents", "notes.txt"])
        validate("download", ["Documents", "picture.png"])
        for part in ["..", "/etc", "a/b", "a\\b", "server.key", ".env", "access-token.txt", "a%2fb", "a."]:
            self.assertFalse(valid_component(part), part)
        for action in ["delete", "upload", "shell"]:
            with self.assertRaises(ValueError):
                validate(action, ["notes.txt"])


@unittest.skipUnless(sys.platform == "linux" and os.geteuid() != 0, "requires unprivileged Linux openat2 execution")
class LinuxReaderTest(unittest.TestCase):
    def test_read_and_reject_links_hardlinks_secrets_and_fifo(self):
        with tempfile.TemporaryDirectory() as root, tempfile.TemporaryDirectory() as outside:
            base = Path(root)
            secret = Path(outside, "private.txt")
            secret.write_text("outside")
            (base / "notes.txt").write_text("approved")
            (base / "secret.txt").write_text("hidden")
            (base / "nested").mkdir()
            (base / "nested" / "inside.txt").write_text("nested")
            # Fixture permissions must not depend on the host's default umask.
            for path in (secret, base / "notes.txt", base / "secret.txt", base / "nested" / "inside.txt"):
                path.chmod(0o600)
            (base / "nested").chmod(0o700)
            (base / "external.txt").symlink_to(secret)
            (base / "escape").symlink_to(outside, target_is_directory=True)
            os.link(secret, base / "hardlink.txt")
            os.mkfifo(base / "pipe.txt")
            with ManagedReader(root) as reader:
                self.assertEqual(reader.run("preview", ["notes.txt"])["text"], "approved")
                self.assertEqual(base64.b64decode(reader.run("download", ["notes.txt"])["base64"]), b"approved")
                self.assertEqual(reader.run("preview", ["nested", "inside.txt"])["text"], "nested")
                scan = reader.run("scan", [])
                self.assertEqual(scan["logicalBytes"], len(b"approvednested"))
                self.assertTrue(scan["truncated"])
                self.assertNotIn("secret.txt", [entry["name"] for entry in scan["entries"]])
                chunk = reader.run("chunk", ["notes.txt"], 0, "-")
                self.assertEqual(base64.b64decode(chunk["base64"]), b"approved")
                self.assertTrue(chunk["eof"])
                with self.assertRaises(PermissionError):
                    reader.run("chunk", ["notes.txt"], 2, "a" * 64)
                large = base / "large.bin"
                large.write_bytes(b"x" * 300000)
                large.chmod(0o600)
                first = reader.run("chunk", ["large.bin"], 0, "-")
                second = reader.run("chunk", ["large.bin"], first["sizeBytes"], first["revision"])
                self.assertFalse(first["eof"])
                self.assertTrue(second["eof"])
                self.assertEqual(len(base64.b64decode(first["base64"]) + base64.b64decode(second["base64"])), 300000)
                large.write_bytes(b"changed")
                with self.assertRaises(PermissionError):
                    reader.run("chunk", ["large.bin"], first["sizeBytes"], first["revision"])
                entries = {item["name"]: item for item in reader.run("list", [])["entries"]}
                self.assertNotIn("secret.txt", entries)
                self.assertEqual(entries["external.txt"]["kind"], "restricted")
                self.assertEqual(entries["hardlink.txt"]["kind"], "restricted")
                self.assertEqual(entries["pipe.txt"]["kind"], "restricted")
                for parts in [["external.txt"], ["escape", "private.txt"], ["hardlink.txt"], ["pipe.txt"], ["secret.txt"]]:
                    with self.assertRaises((OSError, ValueError)):
                        reader.run("preview", parts)


if __name__ == "__main__":
    unittest.main()
