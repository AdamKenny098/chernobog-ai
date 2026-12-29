import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { once } from 'node:events';
import { relayPairedPhoneRequest } from '../scripts/phone-unification-relay.mjs';
import { handleGateway } from '../lib/unification/gateway.mjs';

const prefix = '/api/unification/v1/observatory/devices';
const files = prefix + '/nitro/files/managed-storage';
const service = prefix + '/nitro/services/example@unit.service';
const container = prefix + '/nitro/containers/' + 'a'.repeat(64);
const auth = 'Bearer fixture-owner';
const readBody = async req => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
};
async function listen(t, handler) {
  const server = createServer(handler).listen(0, '127.0.0.1');
  t.after(() => { server.closeAllConnections(); server.close(); });
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}
function raw(origin, path, method = 'GET', headers = {}, body) {
  return new Promise((resolve, reject) => {
    const req = httpRequest(origin, { path, method, headers }, async res => {
      try { resolve({ status: res.statusCode, body: JSON.parse((await readBody(res)).toString()) }); }
      catch (error) { reject(error); }
    });
    req.on('error', reject);
    req.end(body);
  });
}
async function relay(t, options) {
  return listen(t, async (req, res) => {
    if (!await relayPairedPhoneRequest(req, res, options))
      res.writeHead(401, { 'Content-Type': 'application/json' }).end('{"error":"phone_fallback"}');
  });
}

test('all supported Observatory route shapes forward unchanged, with the original bearer and body', async t => {
  const calls = [];
  const root = await relay(t, {
    gateway: 'http://127.0.0.1:3000', authority: 'http://127.0.0.1:3196',
    fetchUpstream: async (target, options) => {
      calls.push({ target: target.href, ...options });
      return Response.json({ ok: true });
    },
  });
  const reads = [prefix, prefix + '/nitro', prefix + '/future_device-2',
    prefix + '/nitro/files', files + '/list', files + '/list/Shared%20Documents',
    files + '/metadata/a.txt', files + '/scan', files + '/preview/a.txt',
    files + '/download/a.txt', files + '/chunk/0/-/a%20b.txt',
    files + '/chunk/1048576/' + 'b'.repeat(64) + '/a.txt', files + '/recycle',
    service, service + '/journal', container];
  const writes = [files + '/mutate', ...['start', 'stop', 'restart', 'enable', 'disable'].map(a => service + '/' + a),
    ...['start', 'stop', 'restart'].map(a => container + '/' + a)];
  for (const path of reads) {
    assert.equal((await raw(root, path, 'GET', { Authorization: auth, 'X-Owner': 'forged' })).status, 200, path);
    const call = calls.at(-1);
    assert.equal(call.target, 'http://127.0.0.1:3000' + path);
    assert.deepEqual(call.headers, { Accept: 'application/json', Authorization: auth });
    assert.equal(call.body, undefined);
    assert.equal(call.redirect, 'error');
  }
  for (const path of writes) {
    const body = '{"action":"fixture"}';
    assert.equal((await raw(root, path, 'POST', { Authorization: auth, 'Content-Type': 'application/json' }, body)).status, 200, path);
    assert.equal(calls.at(-1).target, 'http://127.0.0.1:3000' + path);
    assert.equal(calls.at(-1).body.toString(), body);
    assert.equal(calls.at(-1).headers.Authorization, auth);
  }
  assert.equal(calls.length, reads.length + writes.length);
});

test('malformed paths, unsupported queries and wrong methods never reach either upstream', async t => {
  let calls = 0;
  const root = await relay(t, {
    gateway: 'http://127.0.0.1:3000', authority: 'http://127.0.0.1:3196',
    fetchUpstream: async () => { calls++; return Response.json({ ok: true }); },
  });
  for (const path of [
    prefix + '/', prefix + '//nitro', prefix + '/nitro/shell',
    files + '/list/../a', files + '/list/%2e%2e/a', files + '/list/a%2Fb',
    files + '/list/a%5Cb', files + '/list/a%252Fb', files + '/list/%FF',
    files + '/list/a%20', files + '/preview', files + '/chunk/1/-/a',
    files + '/chunk/1099511627777/-/a', files + '/recycle/a',
    files + '/list/' + Array(33).fill('a').join('/'), files + '/list/' + 'a'.repeat(129),
    prefix + '/nitro/containers/abc', service + '/exec', container + '/enable',
    '/api/unification/v1/observatory/../diagnostics',
    '/api/unification/v1/observatory', 'http://example.invalid' + prefix,
    '//example.invalid' + prefix, prefix + '#ignored', files + '/list/a\\b',
  ]) {
    const response = await raw(root, path);
    assert.ok([400, 404].includes(response.status), path + ': ' + response.status);
  }
  for (const path of [prefix + '?', prefix + '?owner=fixture', files + '/list?path=/etc'])
    assert.equal((await raw(root, path)).status, 400);
  for (const [path, method] of [[prefix, 'POST'], [files + '/mutate', 'GET'], [service + '/start', 'PUT'], [container, 'DELETE']])
    assert.equal((await raw(root, path, method)).status, 405);
  assert.equal(calls, 0);
});

test('isolated HTTP relay to actual gateway: owner, unauthorized, non-owner, revocation, Files and Command Centre', async t => {
  const tokens = new Map([[auth, 'fixture-owner'], ['Bearer fixture-other', 'fixture-other'],
    ['Bearer fixture-disposable', 'fixture-disposable']]);
  const env = { CHERNOBOG_UNIFICATION_OWNER_DEVICES: 'fixture-owner,fixture-disposable',
    CHERNOBOG_OBSERVATORY_ENABLED: '1' };
  const authenticate = req => {
    const deviceId = tokens.get(req.headers.get('authorization'));
    return deviceId ? { deviceId } : null;
  };
  const gateway = await listen(t, async (req, res) => {
    const body = await readBody(req);
    const url = new URL(req.url, 'http://127.0.0.1');
    const segments = url.pathname.slice('/api/unification/v1/'.length).split('/').map(decodeURIComponent);
    const request = new Request(url, { method: req.method, headers: req.headers,
      body: body.length ? body : undefined });
    const answer = await handleGateway(request, segments, authenticate, env);
    res.writeHead(answer.status, { 'Content-Type': 'application/json' });
    res.end(Buffer.from(await answer.arrayBuffer()));
  });
  const authorityCalls = [];
  const authority = await listen(t, (req, res) => {
    authorityCalls.push([req.url, req.headers.authorization]);
    res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}');
  });
  const root = await relay(t, { gateway, authority });
  const get = (path, token) => raw(root, path, 'GET', token ? { Authorization: token } : {});
  for (const path of [prefix, prefix + '/nitro/files', files + '/list/Shared%20Documents']) {
    for (const token of [undefined, 'Bearer invalid']) {
      const result = await get(path, token);
      assert.deepEqual(result, { status: 401, body: { ok: false, error: 'unauthorized' } });
    }
    assert.equal((await get(path, 'Bearer fixture-other')).status, 403);
  }
  const devices = await get(prefix, auth);
  assert.equal(devices.status, 200);
  assert.equal(devices.body.data.devices[0].id, 'nitro');
  const roots = await get(prefix + '/nitro/files', auth);
  assert.equal(roots.status, 200);
  assert.ok(roots.body.data.roots.some(root => root.path === '/etc' && !root.readable));
  // No host filesystem or broker is enabled in the fixture; the real gateway
  // must reject the nested operation rather than let the phone auth handle it.
  assert.deepEqual(await get(files + '/list/Shared%20Documents', auth),
    { status: 503, body: { ok: false, error: 'files_read_disabled' } });
  assert.equal((await raw(root, service + '/restart', 'POST', { Authorization: auth }, '{}')).status, 503);
  assert.equal((await get(prefix, 'Bearer fixture-disposable')).status, 200);
  tokens.delete('Bearer fixture-disposable');
  assert.equal((await get(prefix, 'Bearer fixture-disposable')).status, 401);
  assert.equal((await get('/api/unification/v1/ready', auth)).status, 200);
  assert.equal((await get('/api/personal-assistance/mobile/session', auth)).status, 200);
  assert.deepEqual(authorityCalls, [['/api/personal-assistance/mobile/session', auth]]);
  assert.equal((await get('/api/voice/fixture', auth)).body.error, 'phone_fallback');
});

test('relay retains loopback, redirect, request/response size and JSON boundaries', async t => {
  let calls = 0;
  const root = await relay(t, {
    gateway: 'http://127.0.0.1:3000', authority: 'http://127.0.0.1:3196',
    fetchUpstream: async () => { calls++; return Response.json({ payload: 'x'.repeat(1200000) }); },
  });
  const body = Buffer.alloc(1048577, 120);
  assert.equal((await raw(root, files + '/mutate', 'POST', { 'Content-Length': body.length }, body)).status, 413);
  assert.equal(calls, 0);
  assert.equal((await raw(root, prefix)).status, 502);
  const external = await relay(t, { gateway: 'http://example.invalid',
    fetchUpstream: async () => { assert.fail('external fetch'); } });
  assert.equal((await raw(external, prefix)).status, 502);
  let visits = 0;
  const redirect = await listen(t, (req, res) => {
    visits++; res.writeHead(302, { Location: '/elsewhere' }).end();
  });
  const redirectRelay = await relay(t, { gateway: redirect });
  assert.equal((await raw(redirectRelay, prefix)).status, 502);
  assert.equal(visits, 1);
});
