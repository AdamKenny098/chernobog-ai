import unittest
from trade_hall_backup import build_receipt


class TradeHallBackupTest(unittest.TestCase):
    def test_only_fixed_status_projection(self):
        service = "LoadState=loaded\nResult=success\nExecMainStatus=0\nExecMainExitTimestamp=Tue 2026-12-29 01:00:00 UTC\nEnvironment=secret"
        timer = "LoadState=loaded\nNextElapseUSecRealtime=Wed 2026-12-30 01:00:00 UTC"
        result = build_receipt(service, timer, "2026-12-29T02:00:00Z")
        self.assertEqual(result["job"]["outcome"], "success")
        self.assertEqual(result["job"]["lastRun"], "2026-12-29T01:00:00Z")
        self.assertNotIn("secret", str(result))
        self.assertEqual(build_receipt("", "", "now")["job"]["status"], "unavailable")
