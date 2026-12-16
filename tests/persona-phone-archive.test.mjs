import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { mkdtemp, writeFile, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPhoneCore } from '../scripts/phone-core.mjs';

const token = 'isolated-persona-phone-token-123456789';
const session = '6319df75-cf25-4179-b817-5f3985675d0e';

test('legacy history survives migration and enables authenticated, paged archive search', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'persona-phone-archive-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const old = [{ role: 'user', content: 'Early archived phrase', memoryTarget: 'private metadata' }];
  const legacy = join(dir, session + '.json');
  await writeFile(legacy, JSON.stringify(old));
  let prompt;
  const settings = { token, dataDir: dir, archiveFile: join(dir, 'archive.sqlite'),
    fetchModel: async (_url, init) => {
      prompt = JSON.parse(init.body).messages;
      return Response.json({ message: { content: 'Confirmed archive reply' } });
    } };
  let server;
  async function start() {
    server = (await createPhoneCore(settings)).listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  async function close() {
    if (!server?.listening) return;
    const event = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await event;
  }
  t.after(close);
  await start();
  assert.equal((await stat(settings.archiveFile)).mode & 0o777, 0o600);
  const request = (path, body, authenticated = true) => fetch('http://127.0.0.1:' + server.address().port + path, {
    method: body ? 'POST' : 'GET',
    headers: authenticated ? { Authorization: 'Bearer ' + token } : {},
    body: body && JSON.stringify(body),
  });
  assert.equal((await request('/api/conversations?q=early', undefined, false)).status, 401);
  assert.equal((await request('/api/conversation?session=../../private')).status, 400);
  const discovered = await (await request('/api/conversations?q=ARCHIVED')).json();
  assert.deepEqual(discovered.sessions, [{ id: session, lastRecordedAt: null }]);
  assert.ok((await request('/api/chat', { sessionId: session, message: 'Keep my ongoing context' })).ok);
  assert.equal(prompt.at(-2).content, 'Early archived phrase');
  await close();
  await start();
  const reopened = await (await request('/api/conversation?session=' + session)).json();
  assert.deepEqual(reopened.turns.map(turn => turn.content), ['Early archived phrase', 'Keep my ongoing context', 'Confirmed archive reply']);
  assert.equal(reopened.turns[0].recordedAt, null);
  assert.equal(Object.hasOwn(reopened.turns[0], 'memoryTarget'), false);
  assert.deepEqual(JSON.parse(await readFile(legacy, 'utf8')), old);
});

test('older archived turns use a stable page boundary instead of growing the visible window', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'persona-archive-page-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const turns = Array.from({ length: 60 }, (_, index) => ({ role: 'user', content: 'Turn ' + index }));
  await writeFile(join(dir, session + '.json'), JSON.stringify(turns));
  const server = (await createPhoneCore({ token, dataDir: dir, archiveFile: join(dir, 'archive.sqlite') })).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  const url = 'http://127.0.0.1:' + server.address().port + '/api/conversation?session=' + session;
  const options = { headers: { Authorization: 'Bearer ' + token } };
  const last = await (await fetch(url, options)).json();
  const earlier = await (await fetch(url + '&before=' + last.nextBefore, options)).json();
  assert.equal(last.turns.length, 40);
  assert.equal(earlier.turns.length, 20);
  assert.equal(earlier.nextBefore, null);
  assert.deepEqual([...earlier.turns, ...last.turns].map(turn => turn.content), turns.map(turn => turn.content));
});
