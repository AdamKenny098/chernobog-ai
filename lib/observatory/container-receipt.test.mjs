import test from 'node:test';
import assert from 'node:assert/strict';
import { parseContainerReceipt } from './container-receipt.mjs';
const observedAt = '2026-12-28T15:00:00Z';
const now = Date.parse(observedAt) + 1000;
const valid = { id: 'a'.repeat(64), name: 'file-browser', state: 'running', cpuPercent: 143.5, memoryPercent: 2, memoryBytes: 1000, pids: 3 };
const encode = containers => JSON.stringify({ version: 1, observedAt, containers });
test('container receipt reports only bounded sanitized metadata and metrics', () => {
  const receipt = parseContainerReceipt(encode([{ ...valid, environment: 'SECRET', mounts: ['/etc'], command: 'secret', manageable: true }]), now);
  assert.equal(receipt.status, 'observed');
  assert.deepEqual(receipt.entries, [{ ...valid, restartCount: null, restartPolicy: null, startedAt: null, health: null, manageable: false }]);
  assert.equal(JSON.stringify(receipt).includes('SECRET'), false);
  assert.deepEqual(parseContainerReceipt(encode([]), now).entries, []);
});
test('inspection projects only safe restart, start and health metadata', () => {
  const entry = parseContainerReceipt(encode([{ ...valid, restartCount: 3, restartPolicy: 'always',
    startedAt: '2026-12-27T00:00:00Z', health: 'healthy', config: { secret: true } }]), now).entries[0];
  assert.equal(entry.restartCount, 3);
  assert.equal(entry.startedAt, '2026-12-27T00:00:00Z');
  assert.equal(entry.health, 'healthy');
  assert.equal(entry.config, undefined);
});
test('stale future invalid or duplicate container receipts fail closed', () => {
  for (const [raw, t] of [[encode([valid]), now + 180001], [encode([valid]), now - 10000],
    [encode([valid, valid]), now], [encode([{ ...valid, name: '../etc' }]), now],
    [encode([{ ...valid, id: 'bad' }]), now], [encode([{ ...valid, state: 'unknown' }]), now]])
    assert.equal(parseContainerReceipt(raw, t).status, 'unavailable');
  assert.equal(parseContainerReceipt(encode([{ ...valid, cpuPercent: -1, memoryPercent: 101, pids: 2.5 }]), now).entries[0].cpuPercent, null);
});
