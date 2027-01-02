const pairedPaths = new Map([
  ['session', 'GET'], ['transport', 'GET'], ['enroll', 'POST'], ['recover', 'POST'],
  ['heartbeat', 'POST'], ['notifications', 'POST'], ['notifications/reconcile', 'POST'],
  ['reminders/ack', 'POST'], ['reminders/claim', 'POST'], ['reminders/authorize', 'POST'],
  ['work-schedule/alkimii-roster', 'POST'],
]);

const genesisPrefix = '/api/unification/v1/genesis';
const inGenesis = path => path === genesisPrefix || path.startsWith(genesisPrefix + '/');
const genesisPaths = new Set([genesisPrefix + '/owner/challenge', genesisPrefix + '/owner/confirm']);
const jsonType = /^application\/json(?:\s*;\s*charset=utf-8)?$/i;

const observatoryPrefix = '/api/unification/v1/observatory';
const inObservatory = path => path === observatoryPrefix || path.startsWith(observatoryPrefix + '/');

// Match only the current Android/API contract. Resource existence, permissions,
// pairing, revocation and operation grants are always checked by the gateway.
function observatoryMethod(path) {
  const segments = path.slice(observatoryPrefix.length + 1).split('/');
  const [collection, device, area, resource, action, ...tail] = segments;
  if (collection !== 'devices') return null;
  if (segments.length === 1) return 'GET';
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(device)) return null;
  if (segments.length === 2) return 'GET';
  if (area === 'files') {
    if (segments.length === 3) return 'GET';
    if (resource !== 'managed-storage') return null;
    if (action === 'mutate' || action === 'recycle')
      return tail.length === 0 ? (action === 'mutate' ? 'POST' : 'GET') : null;
    if (!['list', 'metadata', 'scan', 'preview', 'download', 'chunk'].includes(action)) return null;
    let parts = tail;
    if (action === 'chunk') {
      const [offset, revision, ...file] = tail;
      if (!/^\d{1,13}$/.test(offset ?? '') || Number(offset) > 2**40 ||
          !(revision === '-' && Number(offset) === 0) && !/^[a-f0-9]{64}$/.test(revision ?? '')) return null;
      parts = file;
    }
    if (['preview', 'download', 'chunk'].includes(action) && !parts.length) return null;
    if (parts.length > 32) return null;
    // Android emits canonical %20 for spaces. No encoded delimiters, dot
    // segments, double encoding, or alternate interpretations of the path.
    const decoded = parts.map(part => part.replaceAll('%20', ' '));
    if (decoded.join('/').length > 1024 || decoded.some(part =>
      !/^[A-Za-z0-9][A-Za-z0-9_. -]{0,127}$/.test(part) || /[. ]$/.test(part))) return null;
    return 'GET';
  }
  if (area === 'services' && /^[A-Za-z0-9_][A-Za-z0-9_@.:-]{0,150}\.service$/.test(resource ?? '')) {
    if (segments.length === 4 || (segments.length === 5 && action === 'journal')) return 'GET';
    if (segments.length === 5 && ['start', 'stop', 'restart', 'enable', 'disable'].includes(action)) return 'POST';
  }
  if (area === 'containers' && /^[a-f0-9]{64}$/.test(resource ?? '')) {
    if (segments.length === 4) return 'GET';
    if (segments.length === 5 && ['start', 'stop', 'restart'].includes(action)) return 'POST';
  }
  return null;
}

function loopback(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Invalid relay origin');
  }
  return url.origin;
}

export async function relayPairedPhoneRequest(req, res, { gateway, authority, fetchUpstream = fetch }) {
  const send = (status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(data);
    return true;
  };
  const raw = req.url;
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//') ||
      /[\\#\u0000-\u0020\u007f]/.test(raw)) return send(400, '{"ok":false,"error":"invalid_path"}');
  const rawPath = raw.split('?')[0];
  const target = new URL(raw, 'http://localhost');
  const pairedPrefix = '/api/personal-assistance/mobile/';
  const moduleRoute = /^\/api\/unification\/v1\/[a-z][a-z-]*(?:\/[a-f0-9-]{36})?$/.test(target.pathname);
  const pairedRoute = target.pathname.startsWith(pairedPrefix) &&
    pairedPaths.get(target.pathname.slice(pairedPrefix.length)) === req.method;
  const observatory = inObservatory(rawPath) || inObservatory(target.pathname);
  const genesis = inGenesis(rawPath) || inGenesis(target.pathname);
  // Never allow URL normalization to turn a traversal into another relay route.
  if ((genesis || observatory || moduleRoute || pairedRoute) && rawPath !== target.pathname)
    return send(400, '{"ok":false,"error":"invalid_path"}');
  if (observatory) {
    if (raw.includes('?')) return send(400, '{"ok":false,"error":"unsupported_query"}');
    const method = observatoryMethod(rawPath);
    if (!method) return send(404, '{"ok":false,"error":"observatory_route_missing"}');
    if (method !== req.method) return send(405, '{"ok":false,"error":"method_not_allowed"}');
  }
  if (genesis) {
    if (raw.includes('?')) return send(400, '{"ok":false,"error":"unsupported_query"}');
    if (!genesisPaths.has(rawPath)) return send(404, '{"ok":false,"error":"genesis_route_missing"}');
    if (req.method !== 'POST') return send(405, '{"ok":false,"error":"method_not_allowed"}');
    const count = key => req.rawHeaders.filter((value, i) => i % 2 === 0 && value.toLowerCase() === key).length;
    if (count('authorization') > 1 || count('content-type') !== 1 || !jsonType.test(req.headers['content-type'] ?? ''))
      return send(400, '{"ok":false,"error":"invalid_request"}');
  }
  const origin = genesis || observatory || (moduleRoute && ['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) ? gateway :
    pairedRoute ? authority : null;
  if (!origin) return false;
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
        if (size > (genesis ? 4096 : 1048576)) {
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
