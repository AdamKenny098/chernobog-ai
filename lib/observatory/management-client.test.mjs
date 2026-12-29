import test from 'node:test';
import assert from 'node:assert/strict';
import { handleObservatory } from './authority.mjs';
import { managementTarget } from './management-client.mjs';
const identifier = 'a'.repeat(64);
const snapshot = {
  services: { status: 'observed', entries: [{ name: 'example.service' }] },
  containers: { status: 'observed', entries: [{ id: identifier }] },
};
test('management target requires exact observed ID and bounded known verb', () => {
  assert.deepEqual(managementTarget(['devices', 'nitro', 'services', 'example.service', 'restart'], snapshot),
    { kind: 'systemd', resource: 'example.service', action: 'restart' });
  assert.deepEqual(managementTarget(['devices', 'nitro', 'containers', identifier, 'stop'], snapshot),
    { kind: 'docker', resource: identifier, action: 'stop' });
  for (const tail of [['services', 'unknown.service', 'restart'], ['services', 'example.service', 'shell'],
    ['containers', 'example', 'stop'], ['containers', identifier, 'exec'], ['containers', identifier, 'enable']])
    assert.equal(managementTarget(['devices', 'nitro', ...tail], snapshot), null);
});
test('paired owner, explicit opt-in, exact observed target, and broker denial are enforced', async () => {
  const env = { CHERNOBOG_OBSERVATORY_ENABLED: '1', CHERNOBOG_UNIFICATION_OWNER_DEVICES: 'owner' };
  const segments = ['devices', 'nitro', 'services', 'example.service', 'restart'];
  let observed = 0;
  let dispatched = 0;
  const run = (configuration, device = 'owner', path = segments, result = 'denied') =>
    handleObservatory(new Request('https://test.invalid', { method: 'POST' }), path, { deviceId: device },
      configuration, async () => { observed++; return snapshot; }, undefined, undefined,
      async (target, actor) => { dispatched++; assert.equal(actor, 'owner'); assert.equal(target.resource, 'example.service'); return result; });
  assert.equal((await run(env)).status, 503);
  const enabled = { ...env, CHERNOBOG_OBSERVATORY_MANAGEMENT_ENABLED: '1' };
  assert.equal((await run(enabled, 'other')).status, 403);
  assert.equal(observed, 0);
  assert.equal((await run(enabled, 'owner', ['devices', 'nitro', 'services', 'unknown.service', 'stop'])).status, 403);
  assert.equal(dispatched, 0);
  assert.equal((await run(enabled)).status, 403);
  const uncertain = await (await run(enabled, 'owner', segments, 'uncertain')).json();
  assert.deepEqual(uncertain.data, { status: 'uncertain', stateRecheckRequired: true });
  assert.equal(dispatched, 2);
});

test('only observed detail can request the server-side action description', async () => {
  const env = { CHERNOBOG_OBSERVATORY_ENABLED: '1', CHERNOBOG_UNIFICATION_OWNER_DEVICES: 'owner', CHERNOBOG_OBSERVATORY_MANAGEMENT_ENABLED: '1' };
  let calls = 0;
  const describe = async (kind, resource, actor) => { calls++; assert.equal(actor, 'owner'); assert.equal(kind, 'docker'); assert.equal(resource, identifier); return ['stop']; };
  const run = (id, config = env) => handleObservatory(new Request('https://test.invalid'), ['devices','nitro','containers',id], { deviceId: 'owner' }, config,
    async () => snapshot, undefined, undefined, undefined, undefined, describe);
  assert.equal((await run('b'.repeat(64))).status, 404);
  assert.deepEqual((await (await run(identifier, { ...env, CHERNOBOG_OBSERVATORY_MANAGEMENT_ENABLED: '0' })).json()).data.actions, []);
  assert.equal(calls, 0);
  const enabled = (await (await run(identifier)).json()).data;
  assert.deepEqual(enabled.actions, ['stop']);
  assert.equal(enabled.manageable, true);
  assert.equal(calls, 1);
});
