import { permitsObservatoryCapability } from './capabilities.mjs';
import { observeNitro } from './discovery.mjs';
import { fileRootProjection } from './file-policy.mjs';
import { inspectService, isObservedService } from './service-details.mjs';

const devices = Object.freeze({
  nitro: Object.freeze({ id: 'nitro', name: 'Nitro', type: 'homelab', observe: observeNitro }),
});
const readCapabilities = Object.freeze(['devices.read', 'services.read', 'network.read', 'storage.read', 'backups.read', 'filesystem.metadata']);
const headers = { 'Cache-Control': 'no-store' };
const ok = data => Response.json({ ok: true, data }, { headers });
const fail = (status, error) => Response.json({ ok: false, error }, { status, headers });

// Must be called only after the existing gateway authenticates and checks the owner allowlist.
// Recheck the allowlist here; no request body, query, header or display name constitutes a grant.
export function ownerIdentity(device, env) {
  const id = device?.deviceId;
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return null;
  if (typeof env.CHERNOBOG_UNIFICATION_OWNER_DEVICES !== 'string' ||
      !env.CHERNOBOG_UNIFICATION_OWNER_DEVICES.split(',').map(s => s.trim()).includes(id)) return null;
  return { id, kind: 'owner' };
}

const observations = new Map();
const cacheMs = 10_000;
async function observe(id) {
  const state = observations.get(id) ?? {};
  observations.set(id, state);
  if (state.cached && Date.now() - state.captured < cacheMs) return state.cached;
  if (!state.pending) state.pending = devices[id].observe().then(result => {
    state.cached = result;
    state.captured = Date.now();
    return result;
  }).finally(() => { state.pending = undefined; });
  return state.pending;
}

export async function handleObservatory(request, segments, device, env = process.env, sample = observe, inspect = inspectService) {
  const identity = ownerIdentity(device, env);
  if (!identity) return fail(403, 'owner_device_required');
  // Feature disabled unless the deployment deliberately opts in. No mutation enabled in this phase.
  if (env.CHERNOBOG_OBSERVATORY_ENABLED !== '1') return fail(503, 'observatory_disabled');
  if (request.method !== 'GET') return fail(405, 'method_not_allowed');
  const grants = readCapabilities.map(capability => ({ identityId: identity.id, identityKind: identity.kind, capability }));
  const allows = capability => permitsObservatoryCapability(identity, capability, grants, true);
  if (segments.length === 1 && segments[0] === 'devices' && allows('devices.read'))
    return ok({ devices: Object.values(devices).map(({ id, name, type }) => ({ id, name, type, managementEnabled: false })) });
  if (segments.length === 3 && segments[0] === 'devices' && segments[1] === 'nitro' && segments[2] === 'files' && allows('filesystem.metadata'))
    return ok(fileRootProjection());
  if (segments.length === 4 && segments[0] === 'devices' && segments[1] === 'nitro' && segments[2] === 'services' && allows('services.read')) {
    try {
      const observation = await sample('nitro');
      if (observation?.services?.status !== 'observed') return fail(503, 'inventory_unavailable');
      if (!isObservedService(segments[3], observation)) return fail(404, 'service_missing');
      const detail = await inspect(segments[3]);
      return detail ? ok(detail) : fail(503, 'service_observation_unavailable');
    } catch { return fail(503, 'service_observation_unavailable'); }
  }
  if (segments.length !== 2 || segments[0] !== 'devices' || !Object.hasOwn(devices, segments[1])) return fail(404, 'device_missing');
  if (!readCapabilities.every(allows)) return fail(403, 'capability_required');
  try { return ok({ ...await sample(segments[1]), deviceId: segments[1] }); }
  catch { return fail(503, 'observation_unavailable'); }
}

