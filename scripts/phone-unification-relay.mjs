const pairedPaths = new Map([
  ['session', 'GET'], ['transport', 'GET'], ['enroll', 'POST'], ['recover', 'POST'],
  ['heartbeat', 'POST'], ['notifications', 'POST'], ['notifications/reconcile', 'POST'],
  ['reminders/ack', 'POST'], ['reminders/claim', 'POST'], ['reminders/authorize', 'POST'],
  ['work-schedule/alkimii-roster', 'POST'],
]);

function loopback(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Invalid relay origin');
  }
  return url.origin;
}

export async function relayPairedPhoneRequest(req, res, { gateway, authority, fetchUpstream = fetch }) {
  const target = new URL(req.url, 'http://localhost');
  const pairedPrefix = '/api/personal-assistance/mobile/';
  const moduleRoute = /^\/api\/unification\/v1\/[a-z][a-z-]*(?:\/[a-f0-9-]{36})?$/.test(target.pathname);
  const pairedRoute = target.pathname.startsWith(pairedPrefix) &&
    pairedPaths.get(target.pathname.slice(pairedPrefix.length)) === req.method;
  const origin = moduleRoute && ['GET', 'POST', 'PUT', 'DELETE'].includes(req.method) ? gateway :
    pairedRoute ? authority : null;
  if (!origin) return false;

  const send = (status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(data);
    return true;
  };
  if (target.search) return send(400, '{"ok":false,"error":"unsupported_query"}');
  try {
    const headers = { Accept: 'application/json' };
    if (req.headers.authorization) headers.Authorization = req.headers.authorization;
    let body;
    if (['POST', 'PUT'].includes(req.method)) {
      let size = 0;
      const chunks = [];
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > 1048576) {
          req.resume();
          return send(413, '{"ok":false,"error":"request_too_large"}');
        }
        chunks.push(chunk);
      }
      body = Buffer.concat(chunks);
      headers['Content-Type'] = req.headers['content-type'] ?? 'application/json';
    }
    const response = await fetchUpstream(new URL(target.pathname, loopback(origin)), {
      method: req.method, headers, body, redirect: 'error', signal: AbortSignal.timeout(125000),
    });
    if (!response.headers.get('content-type')?.includes('application/json') || !response.body) {
      await response.body?.cancel();
      return send(502, '{"ok":false,"error":"relay_unavailable"}');
    }
    let size = 0;
    const chunks = [];
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > 1200000) return send(502, '{"ok":false,"error":"relay_unavailable"}');
      chunks.push(chunk);
    }
    return send(response.status, Buffer.concat(chunks));
  } catch {
    return send(502, '{"ok":false,"error":"relay_unavailable"}');
  }
}
