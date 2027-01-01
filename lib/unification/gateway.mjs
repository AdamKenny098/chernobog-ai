import { AuthorityUnavailable } from './authority.mjs';
import { createHash } from 'node:crypto';
import { moduleRoute, readConfig } from './config.mjs';
import { cookbook } from './cookbook.mjs';
import { diagnostics } from './diagnostics.mjs';
import { companionHealth } from './persona-health.mjs';
import { capturePersonaTelemetry } from './persona-telemetry.mjs';
import { handleObservatory } from '../observatory/authority.mjs';
import { relayGenesisOwner } from '../genesis/owner-unix-transport.mjs';

const limits = new Map();
const gatewayVersion = 1;
const header = { 'Cache-Control': 'no-store' };
const ok = (data, status = 200) => Response.json({ ok: true, data }, { status, headers: header });
const fail = (status, error) => Response.json({ ok: false, error }, { status, headers: header });

async function readJson(body, limit) {
  if (!body) throw new SyntaxError('Missing JSON');
  const reader = body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) throw new RangeError('JSON limit exceeded');
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally { await reader.cancel().catch(() => undefined); }
}

export async function handleGateway(request, segments, authenticate, env = process.env) {
  const [name, id] = segments;
  if (name === 'health' && segments.length === 1 && request.method === 'GET') return ok({ version: gatewayVersion });
  let device;
  try { device = await authenticate(request, env); }
  catch (error) {
    return error instanceof AuthorityUnavailable ? fail(503, 'identity_unavailable') : fail(401, 'unauthorized');
  }
  if (!device) return fail(401, 'unauthorized');
  const owners = (env.CHERNOBOG_UNIFICATION_OWNER_DEVICES || '').split(',').map(value => value.trim());
  if (!owners.includes(device.deviceId)) return fail(403, 'owner_device_required');

  const now = Math.floor(Date.now() / 60000);
  for (const [key, state] of limits) if (state.window !== now) limits.delete(key);
  const state = limits.get(device.deviceId) || { window: now, count: 0 };
  limits.set(device.deviceId, state);
  if (++state.count > 120) return fail(429, 'rate_limited');

  try {
    if (name === 'genesis') return await relayGenesisOwner(request, segments.slice(1), device, env);
    if (name === 'observatory') return await handleObservatory(request, segments.slice(1), device, env);
    const config = readConfig(env);
    if (segments.length === 1 && name === 'ready' && request.method === 'GET') {
      return ok({ services: Object.fromEntries(Object.entries(config).map(([key, service]) => [key, { configured: Boolean(service.origin) }])) });
    }
    if (segments.length === 1 && name === 'diagnostics' && request.method === 'GET') return ok({ ...await diagnostics(env), gatewayVersion });
    if (segments.length === 1 && name === 'companion-health') {
      if (request.method !== 'GET') return fail(405, 'method_not_allowed');
      return ok(companionHealth(await diagnostics(env)));
    }
    if (segments.length === 1 && name === 'telemetry') {
      if (request.method !== 'GET') return fail(405, 'method_not_allowed');
      return ok(await capturePersonaTelemetry(env));
    }
    if (name === 'cookbook') {
      const valid = segments.length === 1 ? ['GET', 'POST'] : segments.length === 2 &&
        /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id) ? ['GET', 'PUT', 'DELETE'] : [];
      if (!valid.includes(request.method)) return fail(405, 'method_not_allowed');
      const input = ['POST', 'PUT'].includes(request.method) ? await readJson(request.body, 262144) : null;
      const result = cookbook(env.CHERNOBOG_UNIFICATION_COOKBOOK_FILE, request.method, id, input);
      return result ? ok(result, request.method === 'POST' ? 201 : 200) : fail(404, 'recipe_missing');
    }
    const route = segments.length === 1 ? moduleRoute(config, name) : null;
    if (!route) return fail(404, 'module_missing');
    const method = request.method;
    if (!route.methods.includes(method)) return fail(405, 'method_not_allowed');
    if (!route.origin || (['tracker', 'vault', 'progression', 'relationships', 'trade-details'].includes(name) && !route.token)) return fail(503, 'module_unconfigured');
    const headers = { Accept: 'application/json' };
    if (route.token) headers.Authorization = 'Bearer ' + route.token;
    let body;
    if (method === 'POST' || method === 'PUT') {
      const input = await readJson(request.body, 262144);
      if (!input || typeof input !== 'object' || Array.isArray(input)) return fail(400, 'invalid_input');
      const sessionId = 'village-overseer-' + createHash('sha256').update(device.deviceId).digest('hex').slice(0, 36);
      if (name === 'overseer' && input.operation === 'nitroDiagnostics') {
        const sample = await diagnostics(env);
        const services = (sample.services.system ?? []).concat(sample.services.user ?? []);
        const observed = services.map(service => service.name + ': ' + service.state);
        const warnings = sample.warnings.map(warning => warning.name + ': ' + warning.type);
        const reply = ['Nitro observations at ' + sample.capturedAt,
          'CPU: ' + (sample.host.cpuPercent === null ? 'unavailable' : sample.host.cpuPercent + '%'),
          'Free RAM: ' + Math.round(sample.host.memoryFreeBytes / 1048576) + ' MiB',
          'Services: ' + (observed.length ? observed.join(', ') : 'unavailable'),
          'Observations requiring attention: ' + (warnings.length ? warnings.join(', ') : 'none observed'),
        ].join('\n');
        return ok({ reply, diagnostics: sample });
      }
      body = JSON.stringify(['overseer', 'vault'].includes(name) ? { ...input, sessionId, persona: 'overseer' } : input);
      headers['Content-Type'] = 'application/json';
    }
    try {
      const response = await fetch(new URL(route.path, route.origin), {
        method, body, headers, redirect: 'error', cache: 'no-store',
        signal: AbortSignal.timeout(method === 'POST' ? 120000 : 10000),
      });
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
        await response.body?.cancel();
        if (name === 'tracker' && method === 'PUT' && response.status === 409) return fail(409, 'tracker_conflict');
        return fail(response.status === 400 ? 400 : 502, 'upstream_rejected');
      }
      return ok(await readJson(response.body, 1048576));
    } catch (error) {
      return fail(error?.name === 'TimeoutError' ? 504 : 502, 'upstream_unavailable');
    }
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof RangeError) return fail(400, 'invalid_input');
    return fail(503, 'module_unavailable');
  }
}

