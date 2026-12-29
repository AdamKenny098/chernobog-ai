import json
import unittest
from docker_inventory import build_receipt


def row(*values):
    return "\t".join(json.dumps(value) for value in values)


class DockerInventoryTest(unittest.TestCase):
    def test_metrics_and_unavailable_stats(self):
        identifier = "a" * 64
        ps = row(identifier, "file-browser", "running")
        receipt = build_receipt(ps, row(identifier, "123.4%", "2.5%", "12MiB / 4GiB", "6"), "2026-12-28T00:00:00Z")
        entry = receipt["containers"][0]
        self.assertEqual(entry["cpuPercent"], 123.4)
        self.assertEqual(entry["memoryBytes"], 12 * 1024**2)
        self.assertEqual(entry["pids"], 6)
        self.assertIsNone(build_receipt(ps, None, "now")["containers"][0]["memoryBytes"])

    def test_invalid_identity_and_duplicates(self):
        identifier = "b" * 64
        for invalid in [row(identifier, "../etc", "running"), row("short", "valid", "running"),
                        row(identifier, "valid", "unknown"), row(identifier, "valid", "running") + "\n" + row(identifier, "valid", "running")]:
            with self.assertRaises(ValueError):
                build_receipt(invalid, None, "now")


if __name__ == "__main__":
    unittest.main()

