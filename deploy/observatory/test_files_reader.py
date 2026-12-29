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
            (base / "external.txt").symlink_to(secret)
            (base / "escape").symlink_to(outside, target_is_directory=True)
            os.link(secret, base / "hardlink.txt")
            os.mkfifo(base / "pipe.txt")
            with ManagedReader(root) as reader:
                self.assertEqual(reader.run("preview", ["notes.txt"])["text"], "approved")
                self.assertEqual(base64.b64decode(reader.run("download", ["notes.txt"])["base64"]), b"approved")
                self.assertEqual(reader.run("preview", ["nested", "inside.txt"])["text"], "nested")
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

