import test from 'node:test';
import assert from 'node:assert/strict';
import { projectBackupJob } from './backup-live.mjs';
test('live backup status is separate from coverage and isolated restore evidence', () => {
  const result = projectBackupJob('LoadState=loaded\nResult=success\nExecMainStatus=0\nExecMainExitTimestamp=Tue 2026-12-29 01:00:00 UTC\nEnvironment=secret', 
    'LoadState=loaded\nNextElapseUSecRealtime=Wed 2026-12-30 01:00:00 UTC');
  assert.equal(result.outcome, 'success');
  assert.equal(result.lastRun, '2026-12-29T01:00:00.000Z');
  assert.equal(result.recoveryVerified, false);
  assert.deepEqual(result.coverage, []);
  assert.equal(projectBackupJob(null, null).outcome, 'unknown');
});
