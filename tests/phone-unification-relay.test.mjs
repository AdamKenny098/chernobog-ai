import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { relayPairedPhoneRequest } from '../scripts/phone-unification-relay.mjs';

test('phone entry point keeps device calls on the authority and module calls on the gateway', async t => {
  const calls = [];
  const server = createServer(async (req, res) => {
    const handled = await relayPairedPhoneRequest(req, res, {
      gateway: 'http://127.0.0.1:3000', authority: 'http://127.0.0.1:3196',
      fetchUpstream: async (target, options) => {
        calls.push([target.href, options.method, options.headers.Authorization, options.redirect]);
        return Response.json({ ok: true });
      },
    });
    if (!handled) res.writeHead(401).end();
  }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const root = 'http://127.0.0.1:' + server.address().port;
  const headers = { Authorization: 'Bearer fixture-only' };
  const make = path => fetch(root + path, { headers });
  assert.equal((await make('/api/personal-assistance/mobile/session')).status, 200);
  assert.equal((await make('/api/unification/v1/diagnostics')).status, 200);
  assert.equal((await make('/api/personal-assistance/mobile/devices')).status, 401);
  assert.equal((await make('/api/unification/v1/diagnostics?destination=external')).status, 400);
  assert.deepEqual(calls, [
    ['http://127.0.0.1:3196/api/personal-assistance/mobile/session', 'GET', 'Bearer fixture-only', 'error'],
    ['http://127.0.0.1:3000/api/unification/v1/diagnostics', 'GET', 'Bearer fixture-only', 'error'],
  ]);
});
