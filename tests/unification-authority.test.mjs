import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { authenticateOwnerDevice } from '../lib/unification/authority.mjs';
import { handleGateway } from '../lib/unification/gateway.mjs';

test('authoritative device HTTP session controls owner access and fails closed', async t => {
  const valid = 'fixture-token-0123456789-abcdefghijk';
  let revoked = false;
  const server = createServer((request, response) => {
    assert.equal(request.url, '/api/personal-assistance/mobile/session');
    if (revoked || request.headers.authorization !== 'Bearer ' + valid) {
      response.writeHead(401).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      ok: true, device: { deviceId: 'owner', status: 'active', revokedAt: null, displayName: 'Private fixture' },
    }));
  }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const env = {
    CHERNOBOG_UNIFICATION_OVERSEER_ORIGIN: 'http://127.0.0.1:' + server.address().port,
    CHERNOBOG_UNIFICATION_OWNER_DEVICES: 'owner',
  };
  const make = (credential, config = env) => handleGateway(
    new Request('https://gateway.invalid', { headers: credential ? { authorization: 'Bearer ' + credential } : {} }),
    ['ready'], authenticateOwnerDevice, config,
  );
  assert.equal((await make()).status, 401);
  assert.equal((await make(valid + 'wrong')).status, 401);
  assert.equal((await make(valid, { ...env, CHERNOBOG_UNIFICATION_OWNER_DEVICES: 'different' })).status, 403);
  const result = await make(valid);
  assert.equal(result.status, 200);
  assert.doesNotMatch(await result.text(), /fixture|displayName|token/);
  revoked = true;
  assert.equal((await make(valid)).status, 401);
  assert.equal((await make(valid, {})).status, 503);
});
