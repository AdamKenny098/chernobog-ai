import test from 'node:test';
import assert from 'node:assert/strict';
import { handleObservatory } from './authority.mjs';
import { parseServices, parseStorage, parseListeners } from './discovery.mjs';

const owner = { deviceId: 'owner-phone' };
const env = { CHERNOBOG_UNIFICATION_OWNER_DEVICES: owner.deviceId, CHERNOBOG_OBSERVATORY_ENABLED: '1' };
const request = method => new Request('https://gateway.invalid', { method });
const sample = async () => ({ observedAt: '2026-12-28T00:00:00Z' });
const handle = (path, method = 'GET', device = owner, configuration = env, observer = sample) =>
  handleObservatory(request(method), path.split('/'), device, configuration, observer);

test('only allowlisted device and explicit deployment enablement permit reads', async () => {
  assert.equal((await handle('devices', 'GET', { deviceId: 'revoked-or-other' })).status, 403);
  assert.equal((await handle('devices', 'GET', null)).status, 403);
  assert.equal((await handle('devices', 'GET', owner, {})).status, 403);
  assert.equal((await handle('devices', 'GET', owner, { ...env, CHERNOBOG_OBSERVATORY_ENABLED: '0' })).status, 503);
  const result = await (await handle('devices')).json();
  assert.deepEqual(result.data.devices, [{ id: 'nitro', name: 'Nitro', type: 'homelab', managementEnabled: false }]);
});

test('no arbitrary target or unsupported method calls an observer', async () => {
  let observed = 0;
  const observer = async () => { observed++; return sample(); };
  for (const [path, method, status] of [
    ['devices/nitro', 'POST', 405], ['devices/nitro', 'DELETE', 405],
    ['devices/nitro', 'PUT', 405], ['devices/__proto__', 'GET', 404],
    ['devices/constructor', 'GET', 404], ['devices/nitro/logs', 'GET', 404],
    ['devices/remote', 'GET', 404],
  ]) assert.equal((await handle(path, method, owner, env, observer)).status, status);
  assert.equal(observed, 0);
  const response = await handle('devices/nitro', 'GET', owner, env, observer);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await response.json()).data.deviceId, 'nitro');
  assert.equal(observed, 1);
});

test('Files projection is owner-gated and exposes no actual filesystem operations', async () => {
  const response = await handle('devices/nitro/files');
  assert.equal(response.status, 200);
  assert.ok((await response.json()).data.roots.every(root => !root.readable && !root.writable));
  assert.equal((await handle('devices/nitro/files', 'GET', { deviceId: 'other' })).status, 403);
  assert.equal((await handle('devices/nitro/files', 'POST')).status, 405);
  assert.equal((await handle('devices/nitro/files/root')).status, 404);
});

test('inventory parser recognizes installed and active units without returning descriptions', () => {
  const result = parseServices('alpha.service loaded active running SECRET DESCRIPTION\nbeta.service loaded failed failed\n',
    'alpha.service enabled\ngamma.service disabled\ninvalid.service; disabled');
  assert.equal(result.status, 'observed');
  assert.deepEqual(result.entries.map(x => [x.name, x.state, x.boot, x.manageable]),
    [['alpha.service', 'active', 'enabled', false], ['beta.service', 'failed', null, false], ['gamma.service', null, 'disabled', false]]);
  assert.equal(JSON.stringify(result).includes('SECRET'), false);
  assert.equal(parseServices(null, '').status, 'unavailable');
});

test('storage only exposes approved mount names, no invented health', () => {
  const result = parseStorage(JSON.stringify({ blockdevices: [
    { name: 'nvme0n1', type: 'disk', size: 1000, children: [
      { name: 'nvme0n1p1', type: 'part', size: 500, fsavail: 120, 'fsuse%': '76%', mountpoints: ['/', '/root', '/srv/storage'] },
    ] },
  ] }));
  assert.equal(result.entries[1].parent, 'nvme0n1');
  assert.deepEqual(result.entries[1].mounts, ['/', '/srv/storage']);
  assert.equal(result.entries[1].restrictedMountCount, 1);
  assert.equal(result.entries[1].health, null);
  assert.equal(parseStorage('{}').status, 'unavailable');
});

test('listener inventory returns only protocol and port', () => {
  assert.deepEqual(parseListeners('tcp LISTEN 0 128 127.0.0.1:3000 0.0.0.0:*\nudp UNCONN 0 0 [::]:53 [::]:*').entries,
    [{ protocol: 'tcp', port: 3000 }, { protocol: 'udp', port: 53 }]);
  assert.equal(parseListeners(null).status, 'unavailable');
});

