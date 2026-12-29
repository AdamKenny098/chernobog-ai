import unittest
from storage_health import smart_result


class StorageHealthTest(unittest.TestCase):
    def test_only_explicit_status(self):
        self.assertEqual(smart_result('{"smart_status":{"passed":true},"serial_number":"secret"}'), "passed")
        self.assertEqual(smart_result('{"smart_status":{"passed":false}}'), "failed")
        self.assertEqual(smart_result('{"smart_status":{"passed":1}}'), "unavailable")
        self.assertEqual(smart_result('invalid'), "unavailable")
