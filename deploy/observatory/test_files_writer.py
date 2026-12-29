import base64
import hashlib
import os
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile
from files_reader import ManagedReader
from files_writer import ManagedWriter, validate_mutation


def request(action, **fields):
    return {"actor": "paired-owner", "action": action, **fields}


def content(value):
    return base64.b64encode(value).decode("ascii")


class WriterPolicyTest(unittest.TestCase):
    def test_exact_actions_expected_hash_and_confirmation(self):
        self.assertEqual(validate_mutation(request("create", parts=["notes.txt"], content=content(b"hi")))["content"], b"hi")
        for invalid in [request("shell", parts=["notes.txt"]),
                        request("create", parts=[".env"], content=content(b"hi")),
                        request("create", parts=["notes.txt"], content="invalid!"),
                        request("edit", parts=["notes.txt"], content=content(b"hi"), expectedSha256="bad"),
                        request("move", parts=["folder"], destination=["folder", "child"]),
                        request("compress", parts=["folder"], destination=["folder", "archive.zip"]),
                        request("rename", parts=["folder", "file.txt"], destination=["file.txt"]),
                        request("purge", trashId="a" * 32, confirm="b" * 32)]:
            with self.assertRaises(ValueError):
                validate_mutation(invalid)


@unittest.skipUnless(sys.platform == "linux" and os.geteuid() != 0, "requires unprivileged Linux openat2/renameat2 execution")
class WriterKernelTest(unittest.TestCase):
    def test_resumable_upload_confines_staging_and_verifies_digest(self):
        with tempfile.TemporaryDirectory() as root, tempfile.TemporaryDirectory() as audit:
            data = b"x" * 300000
            identifier = "a" * 32
            with ManagedReader(root) as reader, ManagedWriter(reader, audit) as writer:
                self.assertEqual(writer.mutate(request("upload-begin", parts=["large.bin"], uploadId=identifier,
                    totalBytes=len(data), sha256=hashlib.sha256(data).hexdigest()))["status"], "succeeded")
                self.assertEqual(writer.mutate(request("upload-chunk", uploadId=identifier, offset=0, content=content(data[:262144])))["offset"], 262144)
                self.assertEqual(writer.mutate(request("upload-status", uploadId=identifier))["offset"], 262144)
                self.assertFalse(Path(root, "large.bin").exists())
                self.assertEqual(writer.mutate({**request("upload-status", uploadId=identifier), "actor": "another-owner"})["status"], "uncertain")
                self.assertEqual(writer.mutate(request("upload-chunk", uploadId=identifier, offset=0, content=content(b"x")))["status"], "uncertain")
                self.assertEqual(writer.mutate(request("upload-chunk", uploadId=identifier, offset=262144, content=content(data[262144:])))["offset"], len(data))
                self.assertEqual(writer.mutate(request("upload-finish", uploadId=identifier))["status"], "succeeded")
                self.assertEqual(Path(root, "large.bin").read_bytes(), data)
                second = "b" * 32
                self.assertEqual(writer.mutate(request("upload-begin", parts=["cancel.bin"], uploadId=second,
                    totalBytes=1, sha256=hashlib.sha256(b"a").hexdigest()))["status"], "succeeded")
                self.assertEqual(writer.mutate(request("upload-cancel", uploadId=second))["status"], "succeeded")
                self.assertFalse(Path(root, "cancel.bin").exists())

    def test_atomic_edit_conflict_move_recycle_restore_purge_and_audit(self):
        with tempfile.TemporaryDirectory() as root, tempfile.TemporaryDirectory() as audit:
            with ManagedReader(root) as reader, ManagedWriter(reader, audit) as writer:
                self.assertEqual(writer.mutate(request("create", parts=["notes.txt"], content=content(b"first")))["status"], "succeeded")
                self.assertEqual(writer.mutate(request("create", parts=["notes.txt"], content=content(b"overwrite")))["status"], "uncertain")
                self.assertEqual(reader.run("preview", ["notes.txt"])["text"], "first")
                self.assertEqual(writer.mutate(request("edit", parts=["notes.txt"], content=content(b"second"),
                    expectedSha256=hashlib.sha256(b"first").hexdigest()))["status"], "succeeded")
                self.assertEqual(writer.mutate(request("mkdir", parts=["folder"]))["status"], "succeeded")
                self.assertEqual(writer.mutate(request("move", parts=["notes.txt"], destination=["folder", "renamed.txt"]))["status"], "succeeded")
                self.assertEqual(writer.mutate(request("compress", parts=["folder"], destination=["archive.zip"]))["status"], "succeeded")
                with zipfile.ZipFile(Path(root, "archive.zip")) as archive:
                    self.assertEqual(archive.read("folder/renamed.txt"), b"second")
                trashed = writer.mutate(request("trash", parts=["folder", "renamed.txt"]))
                self.assertEqual(trashed["status"], "succeeded")
                self.assertFalse(Path(root, "folder", "renamed.txt").exists())
                self.assertEqual(writer.list_recycle()["entries"][0]["trashId"], trashed["trashId"])
                self.assertEqual(writer.mutate(request("restore", trashId=trashed["trashId"]))["status"], "succeeded")
                self.assertEqual(reader.run("preview", ["folder", "renamed.txt"])["text"], "second")
                trashed = writer.mutate(request("trash", parts=["folder", "renamed.txt"]))
                self.assertEqual(writer.mutate(request("purge", trashId=trashed["trashId"], confirm=trashed["trashId"]))["status"], "succeeded")
                log = Path(audit, "file-mutations.jsonl").read_text()
                self.assertIn('"status":"requested"', log)
                self.assertIn('"status":"succeeded"', log)
                self.assertNotIn(content(b"second"), log)


if __name__ == "__main__":
    unittest.main()
