import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStorageHealth } from './storage-health.mjs';
test('storage health requires fresh, explicit SMART results and suppresses identity details', () => {
  const observedAt = '2026-12-29T00:00:00Z', now = Date.parse(observedAt) + 1000;
  const data = { version: 1, observedAt, drives: [{ name: 'nvme0n1', health: 'passed', serial: 'secret' }] };
  assert.equal(parseStorageHealth(JSON.stringify(data), now).nvme0n1.status, 'passed');
  assert.equal(JSON.stringify(parseStorageHealth(JSON.stringify(data), now)).includes('secret'), false);
  assert.deepEqual(parseStorageHealth(JSON.stringify(data), now + 3600001), {});
  assert.deepEqual(parseStorageHealth(JSON.stringify({ ...data, drives: [{ name: '../sda', health: 'passed' }] }), now), {});
});
