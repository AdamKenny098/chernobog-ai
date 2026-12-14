import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readConfig } from '../lib/unification/config.mjs';
import { handleGateway } from '../lib/unification/gateway.mjs';

const env = { CHERNOBOG_UNIFICATION_OWNER_DEVICES: 'owner' };
const auth = request => {
  if (request.headers.get('authorization') !== 'Bearer paired') throw new Error('Rejected');
  return { deviceId: 'owner' };
};
const request = (path, method = 'GET', body, options = env, authenticate = auth) => handleGateway(
  new Request('https://gateway.invalid', { method, headers: { authorization: 'Bearer paired' }, body: body && JSON.stringify(body) }),
  path.split('/'), authenticate, options,
);

test('rejects external targets, credentials and port conflicts', () => {
  assert.throws(() => readConfig({ CHERNOBOG_UNIFICATION_OVERSEER_ORIGIN: 'http://example.test' }));
  assert.throws(() => readConfig({ CHERNOBOG_UNIFICATION_OVERSEER_ORIGIN: 'http://user:pw@127.0.0.1' }));
  assert.throws(() => readConfig({ CHERNOBOG_UNIFICATION_OVERSEER_ORIGIN: 'http://127.0.0.1:19', CHERNOBOG_UNIFICATION_VILLAGE_ORIGIN: 'http://127.0.0.1:19' }));
});

test('rejects unauthenticated and non-owner devices', async () => {
  assert.equal((await request('vault', 'POST', {}, env, () => { throw new Error('revoked'); })).status, 401);
  assert.equal((await request('vault', 'POST', {}, env, () => ({ deviceId: 'other' }))).status, 403);
  assert.equal((await request('tracker')).status, 503);
  assert.equal((await request('missing')).status, 404);
});

test('uses fixed upstream path and separate credential, rejects redirects', async t => {
  const calls = [];
  let redirect = false;
  const server = createServer((incoming, outgoing) => {
    calls.push([incoming.url, incoming.headers.authorization]);
    if (redirect) {
      outgoing.writeHead(302, { location: '/elsewhere' }).end();
    } else outgoing.writeHead(200, { 'content-type': 'application/json' }).end('{"projects":[]}');
  }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const options = { ...env, CHERNOBOG_UNIFICATION_VILLAGE_ORIGIN: 'http://127.0.0.1:' + server.address().port,
    CHERNOBOG_UNIFICATION_VILLAGE_TOKEN: 'tracker-server-only' };
  const result = await request('tracker', 'GET', undefined, options);
  assert.deepEqual(await result.json(), { ok: true, data: { projects: [] } });
  assert.deepEqual(calls, [['/api/project-tracker', 'Bearer tracker-server-only']]);
  redirect = true;
  assert.equal((await request('tracker', 'GET', undefined, options)).status, 502);
  assert.equal(calls.length, 2);
});

test('recipe validation, persistence, update and deletion', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'chernobog-recipes-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const options = { ...env, CHERNOBOG_UNIFICATION_COOKBOOK_FILE: join(dir, 'cookbook.sqlite') };
  assert.equal((await request('cookbook', 'POST', { title: '' }, options)).status, 400);
  const input = { title: 'Bread', ingredients: ['Flour'], steps: ['Bake'] };
  const created = await request('cookbook', 'POST', input, options);
  assert.equal(created.status, 201);
  const { data: { id } } = await created.json();
  const path = 'cookbook/' + id;
  assert.deepEqual((await (await request(path, 'GET', undefined, options)).json()).data, { id, ...input });
  assert.equal((await request(path, 'PUT', { ...input, title: 'Toast' }, options)).status, 200);
  assert.equal((await (await request(path, 'GET', undefined, options)).json()).data.title, 'Toast');
  assert.equal((await request(path, 'DELETE', undefined, options)).status, 200);
  assert.equal((await request(path, 'GET', undefined, options)).status, 404);
});

test('diagnostics persists a structured sample without upstream credentials', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'chernobog-registry-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'registry.json');
  const result = await request('diagnostics', 'GET', undefined, { ...env, CHERNOBOG_UNIFICATION_REGISTRY_FILE: file });
  const { data } = await result.json();
  assert.equal(data.registryPersisted, true);
  assert.ok(data.host.memoryTotalBytes > 0);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).capturedAt, data.capturedAt);
});
