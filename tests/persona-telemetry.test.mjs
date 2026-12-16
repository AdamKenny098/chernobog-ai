import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { recordTelemetry, readNetworkCounters } from '../lib/unification/persona-telemetry.mjs';
import { handleGateway } from '../lib/unification/gateway.mjs';

const host = { cpuPercent: 0, memoryTotalBytes: 16, memoryFreeBytes: 4, uptimeSeconds: 700,
  storage: { totalBytes: 100, availableBytes: 35 }, networkCounters: { receivedBytes: 21, sentBytes: 34 } };

test('bounded history keeps the first observation per minute, survives reopening and prunes old points', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'persona-telemetry-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'telemetry.sqlite');
  const first = recordTelemetry(file, host, '2026-12-16T08:00:00Z');
  assert.equal(first.storage, 'available');
  assert.equal(first.current.cpuPercent, 0);
  assert.equal(first.current.memoryPercent, 75);
  assert.equal(first.current.storagePercent, 65);
  const same = recordTelemetry(file, { ...host, cpuPercent: 42 }, '2026-12-16T08:00:42Z');
  assert.equal(same.current.cpuPercent, 42);
  assert.equal(same.samples.length, 1);
  assert.equal(same.samples[0].cpuPercent, 0);
  const later = recordTelemetry(file, {}, '2026-12-17T08:01:00Z');
  assert.equal(later.samples.length, 1);
  assert.equal(later.samples[0].cpuPercent, null);
  assert.equal(later.samples[0].sentBytes, null);
});

test('missing history and network readings stay unavailable', async () => {
  const state = recordTelemetry(undefined, {}, '2026-12-16T08:00:00Z');
  assert.equal(state.storage, 'disabled');
  assert.equal(state.current.memoryPercent, null);
  assert.deepEqual(state.samples, []);
  assert.equal(await readNetworkCounters('lo'), null);
  assert.equal(await readNetworkCounters('../../proc'), null);
  assert.equal(await readNetworkCounters('absent-device'), null);
});

test('telemetry requires the owner and can be requested with history disabled', async () => {
  const env = { CHERNOBOG_UNIFICATION_OWNER_DEVICES: 'owner' };
  const makeRequest = (method, authenticate) => handleGateway(
    new Request('https://gateway.invalid', { method }), ['telemetry'], authenticate, env,
  );
  assert.equal((await makeRequest('GET', () => null)).status, 401);
  assert.equal((await makeRequest('GET', () => ({ deviceId: 'other' }))).status, 403);
  assert.equal((await makeRequest('POST', () => ({ deviceId: 'owner' }))).status, 405);
  const result = await makeRequest('GET', () => ({ deviceId: 'owner' }));
  assert.equal(result.status, 200);
  assert.equal((await result.json()).data.storage, 'disabled');
});
