import test from 'node:test';
import assert from 'node:assert/strict';
import { isObservedService, parseServiceDetails } from './service-details.mjs';
import { handleObservatory } from './authority.mjs';

test('only fixed whitelisted numeric/status properties are returned', () => {
  const raw = 'ActiveState=active\nSubState=running\nMainPID=123\nCPUUsageNSec=1000000000\nMemoryCurrent=4096\nTasksCurrent=4\nActiveEnterTimestampMonotonic=5000000\nRequires=example.service ../../etc\nEnvironment=SECRET=token\nExecStart=/bin/sh';
  const detail = parseServiceDetails(raw, 'example.service', 15);
  assert.equal(detail.cpuTimeNanoseconds, 1000000000);
  assert.equal(detail.memoryBytes, 4096);
  assert.equal(detail.uptimeSeconds, 10);
  assert.deepEqual(detail.dependencies.requires, ['example.service']);
  assert.equal(detail.manageable, false);
  assert.equal(JSON.stringify(detail).includes('SECRET'), false);
  assert.equal(JSON.stringify(detail).includes('/bin/sh'), false);
  assert.equal(parseServiceDetails('ActiveState=active\nMemoryCurrent=18446744073709551615', 'example.service', 15).memoryBytes, null);
});
test('service identifier must match the observed registry exactly', () => {
  const snapshot = { services: { status: 'observed', entries: [{ name: 'example.service' }] } };
  assert.equal(isObservedService('example.service', snapshot), true);
  for (const name of ['--help.service', '../example.service', '/etc', 'example.service;id', 'unknown.service'])
    assert.equal(isObservedService(name, snapshot), false);
  assert.equal(isObservedService('example.service', { services: { status: 'unavailable', entries: [{ name: 'example.service' }] } }), false);
});
test('service endpoint rejects unobserved resources before inspector dispatch', async () => {
  const snapshot = async () => ({ services: { status: 'observed', entries: [{ name: 'example.service' }] } });
  let invocations = 0;
  const inspect = async name => { invocations++; return { name, manageable: false }; };
  const env = { CHERNOBOG_OBSERVATORY_ENABLED: '1', CHERNOBOG_UNIFICATION_OWNER_DEVICES: 'owner' };
  const run = (name, method = 'GET', owner = 'owner') => handleObservatory(new Request('https://test.invalid', { method }),
    ['devices', 'nitro', 'services', name], { deviceId: owner }, env, snapshot, inspect);
  assert.equal((await run('unknown.service')).status, 404);
  assert.equal((await run('example.service', 'POST')).status, 405);
  assert.equal((await run('example.service', 'GET', 'other')).status, 403);
  assert.equal(invocations, 0);
  assert.equal((await run('example.service')).status, 200);
  assert.equal(invocations, 1);
});

