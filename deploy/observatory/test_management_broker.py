import unittest
from management_broker import validate_policy, plan, describe


class BrokerPolicyTest(unittest.TestCase):
    def test_description_only_returns_exact_grants(self):
        policy = {"version": 1, "systemd": {"example.service": ["restart"]}, "docker": {}}
        request = {"kind": "systemd", "resource": "example.service", "action": "describe", "actor": "owner"}
        self.assertEqual(describe(policy, request), ["restart"])
        self.assertEqual(describe(policy, {**request, "resource": "unknown.service"}), [])
        self.assertIsNone(plan(policy, request))
    def test_empty_policy_never_grants_any_operation(self):
        policy = {"version": 1, "systemd": {}, "docker": {}}
        request = {"kind": "systemd", "resource": "example.service", "action": "restart", "actor": "paired-owner"}
        self.assertIsNone(plan(policy, request))

    def test_exact_systemd_grants_and_protected_resources(self):
        policy = {"version": 1, "systemd": {"example.service": ["restart"]}, "docker": {}}
        request = {"kind": "systemd", "resource": "example.service", "action": "restart", "actor": "paired-owner"}
        self.assertEqual(plan(policy, request), ["/usr/bin/systemctl", "--no-pager", "restart", "--", "example.service"])
        for override in [{"action": "stop"}, {"resource": "unknown.service"}, {"resource": "--help"}, {"actor": "a\nlog"}, {"action": "restart;id"}]:
            self.assertIsNone(plan(policy, {**request, **override}))
        for unit in ["chernobog.service", "docker.service", "tailscaled.service", "systemd-resolved.service", "chernobog-mobile-foundry.service",
                     "chernobog-observatory-docker.service", "chernobog-observatory-storage-health.service",
                     "chernobog-observatory-trade-hall-backup.service"]:
            with self.assertRaises(ValueError):
                validate_policy({"version": 1, "systemd": {unit: ["restart"]}, "docker": {}})

    def test_docker_uses_exact_immutable_id_and_fixed_commands(self):
        identifier = "a" * 64
        policy = {"version": 1, "systemd": {}, "docker": {identifier: ["start"]}}
        request = {"kind": "docker", "resource": identifier, "action": "start", "actor": "paired-owner"}
        self.assertEqual(plan(policy, request), ["/usr/bin/docker", "--host", "unix:///var/run/docker.sock", "start", identifier])
        self.assertIsNone(plan(policy, {**request, "resource": "file-browser"}))
        with self.assertRaises(ValueError):
            validate_policy({"version": 1, "systemd": {}, "docker": {identifier: ["exec"]}})


if __name__ == "__main__":
    unittest.main()
