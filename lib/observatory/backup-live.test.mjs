import test from 'node:test';
import assert from 'node:assert/strict';
import { projectBackupJob, parseTradeHallLive } from './backup-live.mjs';
test('live backup status is separate from coverage and isolated restore evidence', () => {
  const result = projectBackupJob('LoadState=loaded\nResult=success\nExecMainStatus=0\nExecMainExitTimestamp=Tue 2026-12-29 01:00:00 UTC\nEnvironment=secret', 
    'LoadState=loaded\nNextElapseUSecRealtime=Wed 2026-12-30 01:00:00 UTC');
  assert.equal(result.outcome, 'success');
  assert.equal(result.lastRun, '2026-12-29T01:00:00.000Z');
  assert.equal(result.recoveryVerified, false);
  assert.deepEqual(result.coverage, []);
  assert.equal(projectBackupJob(null, null).outcome, 'unknown');
});
test('Trade Hall live receipt is fresh, status-only and never verifies recovery', () => {
  const observedAt = '2026-12-29T01:00:00Z', now = Date.parse(observedAt) + 1000;
  const raw = JSON.stringify({version: 1, observedAt, job: {id: 'trade-hall-backup', status: 'observed',
    lastRun: observedAt, outcome: 'success', recoveryVerified: true, secret: 'token'}});
  const result = parseTradeHallLive(raw, now);
  assert.equal(result.outcome, 'success');
  assert.equal(result.recoveryVerified, false);
  assert.equal(JSON.stringify(result).includes('token'), false);
  assert.equal(parseTradeHallLive(raw, now + 180001).status, 'unavailable');
});
