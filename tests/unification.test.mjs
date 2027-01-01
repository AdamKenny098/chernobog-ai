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

test('Observatory remains behind paired gateway authentication and explicit feature flag', async () => {
  const enabled = { ...env, CHERNOBOG_OBSERVATORY_ENABLED: '1' };
  assert.equal((await request('observatory/devices', 'GET', null, enabled, () => null)).status, 401);
  assert.equal((await request('observatory/devices', 'GET', null, enabled, () => ({ deviceId: 'other' }))).status, 403);
  assert.equal((await request('observatory/devices')).status, 503);
  assert.equal((await request('observatory/devices/nitro', 'POST', {}, enabled)).status, 405);
  assert.equal((await request('observatory/devices/constructor', 'GET', null, enabled)).status, 404);
  const response = await request('observatory/devices', 'GET', null, enabled);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.devices[0].id, 'nitro');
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

test('owner tracker writes preserve the board revision and upstream conflict without exposing credentials', async t => {
  const calls = [];
  let upstreamStatus = 200;
  const server = createServer(async (incoming, outgoing) => {
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    calls.push([incoming.method, incoming.url, incoming.headers.authorization, JSON.parse(Buffer.concat(chunks))]);
    outgoing.writeHead(upstreamStatus, { 'content-type': 'application/json' }).end(
      JSON.stringify(upstreamStatus === 200 ? { revision: 8, projects: [] } : { message: 'private upstream detail' }),
    );
  }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const options = { ...env, CHERNOBOG_UNIFICATION_VILLAGE_ORIGIN: 'http://127.0.0.1:' + server.address().port,
    CHERNOBOG_UNIFICATION_VILLAGE_TOKEN: 'tracker-server-only' };
  const board = { revision: 7, projects: [] };
  assert.equal((await request('tracker', 'PUT', board, options, () => ({ deviceId: 'other' }))).status, 403);
  assert.equal((await request('tracker', 'PUT', board, options, () => null)).status, 401);
  assert.equal((await request('tracker/extra', 'PUT', board, options)).status, 404);
  assert.equal((await request('tracker', 'POST', board, options)).status, 405);
  assert.equal(calls.length, 0);
  assert.deepEqual(await (await request('tracker', 'PUT', board, options)).json(), { ok: true, data: { revision: 8, projects: [] } });
  assert.deepEqual(calls, [['PUT', '/api/project-tracker', 'Bearer tracker-server-only', board]]);
  upstreamStatus = 409;
  const conflict = await request('tracker', 'PUT', board, options);
  assert.equal(conflict.status, 409);
  assert.deepEqual(await conflict.json(), { ok: false, error: 'tracker_conflict' });
});

test('relationship and Trade Hall detail routes use the fixed authenticated Village authority', async t => {
  const calls = [];
  const server = createServer((incoming, outgoing) => {
    calls.push([incoming.method, incoming.url, incoming.headers.authorization]);
    incoming.resume();
    outgoing.writeHead(200, { 'content-type': 'application/json' }).end('{}');
  }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const local = { ...env, CHERNOBOG_UNIFICATION_VILLAGE_ORIGIN: 'http://127.0.0.1:' + server.address().port };
  const keys = { ...local, CHERNOBOG_UNIFICATION_VILLAGE_PROGRESSION_TOKEN: 'village-server-only' };
  for (const route of ['relationships', 'trade-details']) {
    assert.equal((await request(route, 'GET', undefined, local)).status, 503);
    assert.equal((await request(route, 'GET', undefined, keys, () => ({ deviceId: 'other' }))).status, 403);
    assert.equal((await request(route, 'GET', undefined, keys)).status, 200);
  }
  assert.equal((await request('relationships', 'POST', { action: 'status' }, keys)).status, 200);
  assert.equal((await request('trade-details', 'DELETE', undefined, keys)).status, 405);
  assert.equal((await request('trade-details', 'POST', { action: 'control', confirm: true, paused: true }, keys)).status, 200);
  assert.deepEqual(calls, [
    ['GET', '/api/relationships', 'Bearer village-server-only'],
    ['GET', '/api/trade-hall/operator', 'Bearer village-server-only'],
    ['POST', '/api/relationships', 'Bearer village-server-only'],
    ['POST', '/api/trade-hall/operator', 'Bearer village-server-only'],
  ]);
});


test('Genesis routes require existing owner auth, separate opt-in and exact paths', async () => {
  const enabled = { ...env, CHERNOBOG_GENESIS_GATEWAY_ENABLED: '1', CHERNOBOG_GENESIS_OWNER_DEVICES: 'owner' };
  const path = 'genesis/owner/challenge';
  assert.equal((await request(path, 'POST', {}, enabled, () => null)).status, 401);
  assert.equal((await request(path, 'POST', {}, enabled, () => ({ deviceId: 'other' }))).status, 403);
  const disabled = await request(path, 'POST', {});
  assert.equal(disabled.status, 503);
  assert.equal((await disabled.json()).error, 'genesis_gateway_disabled');
  assert.equal((await request(path, 'POST', {}, { ...enabled, CHERNOBOG_GENESIS_OWNER_DEVICES: '' })).status, 403);
  assert.equal((await request('genesis/owner/execute', 'POST', {}, enabled)).status, 404);
  assert.equal((await request('genesis/owner/challenge/extra', 'POST', {}, enabled)).status, 404);
  assert.equal((await request(path, 'GET', null, enabled)).status, 405);
  // A legacy fixture bearer is accepted by the gateway fixture authenticator
  // but must not be forwarded to the private Genesis socket.
  assert.equal((await request(path, 'POST', {}, enabled)).status, 401);
});
