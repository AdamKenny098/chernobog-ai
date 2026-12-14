import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseTcpListeners } from '../lib/unification/inventory.mjs';
import { diagnostics } from '../lib/unification/diagnostics.mjs';

test('port ownership is only asserted for process metadata provided by the OS', () => {
  const snapshot = parseTcpListeners([
    'LISTEN 0 128 127.0.0.1:3194 0.0.0.0:* users:(("python3",pid=1234,fd=5))',
    'LISTEN 0 128 [::1]:3196 [::]:*',
  ].join('\n'));
  assert.deepEqual(snapshot, [
    { port: 3194, processes: [{ name: 'python3', pid: 1234 }], ownershipObserved: true },
    { port: 3196, processes: [], ownershipObserved: false },
  ]);
  assert.equal(parseTcpListeners(null), null);
});

test('backup receipts expose only validated fields and do not claim independent verification', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'chernobog-backup-receipt-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const file = join(folder, 'receipt.json');
  await writeFile(file, JSON.stringify({ entries: [
    { service: 'core', checkedAt: '2026-12-14T02:40:50Z', integrity: 'passed', location: '/private/core.db', secret: 'private fixture' },
    { service: 'invalid entry', checkedAt: 'not a date', integrity: 'passed' },
  ] }));
  const snapshot = await diagnostics({ CHERNOBOG_UNIFICATION_BACKUP_RECEIPT: file });
  assert.deepEqual(snapshot.backups, { verification: 'receipt_reported', entries: [
    { service: 'core', checkedAt: '2026-12-14T02:40:50Z', integrity: 'passed', location: '/private/core.db' },
  ] });
});
