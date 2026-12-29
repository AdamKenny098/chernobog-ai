import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBackupReceipt } from './backup-receipt.mjs';

const observedAt = '2026-12-28T15:00:00Z';
const snapshotId = 'a'.repeat(64);
const valid = { id: 'homelab', lastRun: observedAt, outcome: 'success', coverage: ['core-state'], snapshotId, snapshotAt: observedAt,
  coverageEvidence: { snapshotId, evidenceId: 'membership-1', method: 'verified_membership', datasets: ['core-state'] } };
const encode = jobs => JSON.stringify({ version: 2, observedAt, jobs });
test('job success and coverage never establish recoverability', () => {
  const result = parseBackupReceipt(encode([valid]));
  assert.equal(result.entries[0].outcome, 'success');
  assert.equal(result.entries[0].recoveryVerified, false);
  assert.equal(result.recoveryVerified, false);
});
test('recovery requires explicit isolated, coverage-matched dated evidence', () => {
  const recovery = { isolated: true, result: 'passed', evidenceId: 'restore-20261228', verifiedAt: observedAt, backupRunAt: observedAt, datasets: ['core-state'], snapshotId, checksumMatched: true };
  const parse = r => parseBackupReceipt(encode([{ ...valid, recovery: r }])).entries[0];
  assert.equal(parse(recovery).recoveryVerified, true);
  for (const bad of [{ isolated: false }, { evidenceId: null }, { datasets: ['phone-state'] }, { result: 'failed' }, { verifiedAt: '2027-01-01T00:00:00Z' }, { backupRunAt: '2026-12-27T15:00:00Z' }, { snapshotId: 'b'.repeat(64) }, { checksumMatched: false }])
    assert.equal(parse({ ...recovery, ...bad }).recoveryVerified, false);
  assert.equal(parseBackupReceipt(encode([{ ...valid, outcome: 'failure', recovery }])).recoveryVerified, false);
  assert.equal(parseBackupReceipt(JSON.stringify({version: 1, observedAt, jobs: [{...valid, recovery}]})).recoveryVerified, false);
});
test('receipt does not echo arbitrary fields, paths, or unknown coverage', () => {
  const result = parseBackupReceipt(encode([{ ...valid, secret: 'token', coverage: ['/root/key', 'core-state'] }]));
  assert.deepEqual(result.entries[0].coverage, ['core-state']);
  assert.equal(JSON.stringify(result).includes('token'), false);
  assert.equal(JSON.stringify(result).includes('/root'), false);
  assert.equal(parseBackupReceipt(encode([valid, valid])).status, 'unavailable');
  assert.equal(parseBackupReceipt('a'.repeat(65537)).status, 'unavailable');
  assert.equal(parseBackupReceipt('{}').status, 'unavailable');
});
