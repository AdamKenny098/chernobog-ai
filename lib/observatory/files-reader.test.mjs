import test from 'node:test';
import assert from 'node:assert/strict';
import { handleObservatory } from './authority.mjs';
const env = { CHERNOBOG_OBSERVATORY_ENABLED: '1', CHERNOBOG_UNIFICATION_OWNER_DEVICES: 'owner' };
const base = ['devices', 'nitro', 'files'];
test('file reads require opt-in and trusted paired owner; projection only unlocks after successful probe', async () => {
  let calls = [];
  const reader = async (...args) => { calls.push(args); return args[1] === 'metadata' ? { kind: 'directory' } : { entries: [] }; };
  const run = (tail, configuration = env, device = 'owner', method = 'GET') => handleObservatory(
    new Request('https://test.invalid', { method }), [...base, ...tail], { deviceId: device }, configuration, undefined, undefined, reader);
  assert.equal((await run(['managed-storage', 'list'])).status, 503);
  const off = await (await run([])).json();
  assert.equal(off.data.roots[0].readable, false);
  const enabled = { ...env, CHERNOBOG_OBSERVATORY_FILES_READ_ENABLED: '1' };
  assert.equal((await run(['managed-storage', 'list'], enabled, 'other')).status, 403);
  assert.equal((await run(['managed-storage', 'list'], enabled, 'owner', 'POST')).status, 405);
  assert.equal(calls.length, 0);
  const on = await (await run([], enabled)).json();
  assert.equal(on.data.roots[0].readable, true);
  assert.equal(on.data.roots[0].writable, false);
  assert.equal((await run(['managed-storage', 'list', 'Documents'], enabled)).status, 200);
  assert.deepEqual(calls[1], ['managed-storage', 'list', ['Documents']]);
  assert.equal((await run(['managed-storage', 'download', 'notes.txt'], enabled)).status, 200);
});
test('invalid file path or action never reaches the Linux helper', async () => {
  let calls = 0;
  const run = tail => handleObservatory(new Request('https://test.invalid'), [...base, ...tail], { deviceId: 'owner' },
    { ...env, CHERNOBOG_OBSERVATORY_FILES_READ_ENABLED: '1' }, undefined, undefined, async () => { calls++; return {}; });
  for (const tail of [['/etc', 'list'], ['managed-storage', 'list', '..'], ['managed-storage', 'preview', 'secret.txt'],
    ['managed-storage', 'preview', 'a/b'], ['managed-storage', 'upload', 'file.txt'], ['managed-storage', 'purge', 'file.txt']])
    assert.equal((await run(tail)).status, 403);
  assert.equal(calls, 0);
});
test('bounded scan and revision-bound chunk are owner-only with strict offset and path validation', async () => {
  const calls = [];
  const run = (tail, deviceId = 'owner') => handleObservatory(new Request('https://test.invalid'), [...base, ...tail], { deviceId },
    { ...env, CHERNOBOG_OBSERVATORY_FILES_READ_ENABLED: '1' }, undefined, undefined, async (...args) => { calls.push(args); return {}; });
  assert.equal((await run(['managed-storage', 'scan'])).status, 200);
  assert.equal((await run(['managed-storage', 'chunk', '0', '-', 'notes.txt'])).status, 200);
  assert.deepEqual(calls.at(-1), ['managed-storage', 'chunk', ['notes.txt'], { offset: 0, revision: '-' }]);
  assert.equal((await run(['managed-storage', 'chunk', '1', '-', 'notes.txt'])).status, 400);
  assert.equal((await run(['managed-storage', 'chunk', '0', '-', '..'])).status, 403);
  assert.equal((await run(['managed-storage', 'chunk', '0', '-', 'notes.txt'], 'other')).status, 403);
  assert.equal(calls.length, 2);
});
