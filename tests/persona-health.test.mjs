import assert from 'node:assert/strict';
import test from 'node:test';
import { expectedServices } from '../lib/unification/inventory.mjs';
import { handleGateway } from '../lib/unification/gateway.mjs';
import { companionHealth, healthFreshnessMs } from '../lib/unification/persona-health.mjs';

const now = Date.parse('2026-12-16T08:00:00Z');
const capturedAt = new Date(now).toISOString();

function snapshot() {
  const units = scope => expectedServices.filter(unit => unit.scope === scope)
    .map(unit => ({ name: unit.name, state: 'active', directory: '/private/path' }));
  return {
    capturedAt,
    services: { system: units('system'), user: units('user') },
    upstreams: [{ name: 'overseer', state: 'reachable', lastSuccess: capturedAt }],
  };
}

test('only fresh affirmative observations produce operational health', () => {
  const data = snapshot();
  const result = companionHealth(data, now);
  assert.equal(result.status, 'operational');
  assert.equal(result.incidents.length, 0);
  assert.equal(JSON.stringify(result).includes('/private/path'), false);
  assert.equal(companionHealth(data, now + healthFreshnessMs + 1).status, 'stale');
  assert.equal(companionHealth(data, now - 1).status, 'stale');
  data.services.user = null;
  assert.equal(companionHealth(data, now).status, 'unknown');
  assert.equal(companionHealth(data, now).services.find(unit => unit.scope === 'user').state, 'unknown');
});

test('confirmed essential failures and upstream transport warnings remain distinct', () => {
  const data = snapshot();
  data.services.system.find(unit => unit.name === 'chernobog-overseer.service').state = 'failed';
  data.upstreams[0].state = 'unreachable';
  const result = companionHealth(data, now);
  assert.equal(result.status, 'critical');
  assert.deepEqual(result.incidents.map(({ severity, reason }) => [severity, reason]),
    [['critical', 'service_failed'], ['warning', 'unreachable']]);
  assert.deepEqual(companionHealth(data, now + healthFreshnessMs + 1).incidents, []);
});

test('companion health uses owner authentication and offers read-only observations', async () => {
  const env = { CHERNOBOG_UNIFICATION_OWNER_DEVICES: 'owner' };
  const makeRequest = (method, authenticate) => handleGateway(
    new Request('https://gateway.invalid', { method }), ['companion-health'], authenticate, env,
  );
  assert.equal((await makeRequest('GET', () => null)).status, 401);
  assert.equal((await makeRequest('GET', () => ({ deviceId: 'other' }))).status, 403);
  assert.equal((await makeRequest('POST', () => ({ deviceId: 'owner' }))).status, 405);
  const read = await makeRequest('GET', () => ({ deviceId: 'owner' }));
  assert.equal(read.status, 200);
  const { data } = await read.json();
  assert.ok(['degraded', 'critical', 'unknown'].includes(data.status));
  assert.ok(data.services.length > 0);
});
