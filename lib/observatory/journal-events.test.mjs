import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJournalEvents } from './journal-events.mjs';
import { handleObservatory } from './authority.mjs';
test('journal event projection never emits raw messages or other structured fields', () => {
  const raw = JSON.stringify({ PRIORITY: '3', __REALTIME_TIMESTAMP: '1760000000000000', MESSAGE: 'secret', _CMDLINE: 'token' });
  const result = parseJournalEvents(raw + '\n' + JSON.stringify({ PRIORITY: '8', __REALTIME_TIMESTAMP: '1760000000000000' }));
  assert.equal(result.entries.length, 1);
  assert.deepEqual(Object.keys(result.entries[0]), ['observedAt', 'priority']);
  assert.equal(JSON.stringify(result).includes('secret'), false);
  assert.equal(parseJournalEvents('x'.repeat(1300000)).status, 'unavailable');
});
test('live journal route is owner gated, disabled by default and observed resource scoped', async () => {
  const env = { CHERNOBOG_OBSERVATORY_ENABLED: '1', CHERNOBOG_UNIFICATION_OWNER_DEVICES: 'owner' };
  const run = (unit, flags = env, deviceId = 'owner') => handleObservatory(new Request('https://test.invalid'),
    ['devices','nitro','services',unit,'journal'], { deviceId }, flags,
    async () => ({ services: { status: 'observed', entries: [{ name: 'fixture.service' }] } }));
  assert.equal((await run('fixture.service')).status, 503);
  assert.equal((await run('fixture.service', env, 'other')).status, 403);
  assert.equal((await run('unknown.service', { ...env, CHERNOBOG_OBSERVATORY_JOURNAL_METADATA_ENABLED: '1' })).status, 404);
});
