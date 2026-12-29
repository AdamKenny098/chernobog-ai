import test from 'node:test';
import assert from 'node:assert/strict';
import { handleObservatory } from './authority.mjs';
import { planMutation } from './files-mutation.mjs';
const env = { CHERNOBOG_OBSERVATORY_ENABLED: '1', CHERNOBOG_UNIFICATION_OWNER_DEVICES: 'owner',
  CHERNOBOG_OBSERVATORY_FILES_READ_ENABLED: '1', CHERNOBOG_OBSERVATORY_FILES_WRITE_ENABLED: '1' };
const path = ['devices','nitro','files','managed-storage','mutate'];
test('mutation planner rejects actor spoofing, unsafe targets and invalid confirmations', () => {
  assert.deepEqual(planMutation({ action: 'mkdir', parts: ['Docs'] }, 'owner'), { action: 'mkdir', parts: ['Docs'], actor: 'owner' });
  for (const input of [{ action: 'mkdir', parts: ['..'] }, { action: 'mkdir', parts: ['Docs'], actor: 'other' },
    { action: 'edit', parts: ['file.txt'], content: 'aA==', expectedSha256: 'bad' },
    { action: 'upload', parts: ['key.pem'], content: 'aA==' },
    { action: 'move', parts: ['Docs'], destination: ['Docs','child'] },
    { action: 'purge', trashId: 'a'.repeat(32), confirm: 'b'.repeat(32) }])
    assert.equal(planMutation(input, 'owner'), null);
});
test('write route requires active owner and both flags before bounded helper dispatch', async () => {
  let calls = 0;
  const writer = async (operation, input) => { calls++; assert.equal(operation, 'mutate'); assert.equal(input.actor, 'owner'); return { status: 'uncertain' }; };
  const run = (input, config = env, device = 'owner') => handleObservatory(new Request('https://test.invalid', { method: 'POST', body: JSON.stringify(input) }),
    path, { deviceId: device }, config, undefined, undefined, undefined, undefined, writer);
  assert.equal((await run({ action: 'mkdir', parts: ['Docs'] }, { ...env, CHERNOBOG_OBSERVATORY_FILES_WRITE_ENABLED: '0' })).status, 503);
  assert.equal((await run({ action: 'mkdir', parts: ['Docs'] }, env, 'other')).status, 403);
  assert.equal((await run({ action: 'mkdir', parts: ['../root'] })).status, 400);
  assert.equal((await run({ action: 'upload', parts: ['x.txt'], content: 'a'.repeat(400000) })).status, 400);
  assert.equal(calls, 0);
  assert.equal((await (await run({ action: 'mkdir', parts: ['Docs'] })).json()).data.status, 'uncertain');
  assert.equal(calls, 1);
});
test('resumable transfer plan limits lengths, actor, offsets and requires independent enable flag', async () => {
  const uploadId = 'a'.repeat(32);
  const begin = { action: 'upload-begin', parts: ['file.bin'], uploadId, totalBytes: 300000, sha256: 'b'.repeat(64) };
  assert.equal(planMutation(begin, 'owner').actor, 'owner');
  assert.equal(planMutation({ ...begin, totalBytes: 1024**3 + 1 }, 'owner'), null);
  assert.equal(planMutation({ action: 'upload-chunk', uploadId, offset: -1, content: 'aA==' }, 'owner'), null);
  let calls = 0;
  const run = config => handleObservatory(new Request('https://test.invalid', { method: 'POST', body: JSON.stringify(begin) }),
    path, { deviceId: 'owner' }, config, undefined, undefined, undefined, undefined, async () => { calls++; return { status: 'succeeded' }; });
  assert.equal((await run(env)).status, 503);
  assert.equal((await run({ ...env, CHERNOBOG_OBSERVATORY_LARGE_UPLOAD_ENABLED: '1' })).status, 200);
  assert.equal(calls, 1);
});
