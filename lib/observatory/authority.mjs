import { permitsObservatoryCapability } from './capabilities.mjs';
import { observeNitro } from './discovery.mjs';
import { fileRootProjection, planFilePath } from './file-policy.mjs';
import { readManagedFile } from './files-reader.mjs';
import { inspectService, isObservedService } from './service-details.mjs';
import { persistServiceHistory, readServiceHistory, readContainerHistory } from './service-history.mjs';
import { brokerMutation, brokerActions, managementTarget } from './management-client.mjs';
import { callFileWriter, readMutationRequest } from './files-mutation.mjs';
import { inspectJournalEvents } from './journal-events.mjs';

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
    persistServiceHistory(process.env.CHERNOBOG_OBSERVATORY_HISTORY_DB, id, result);
    state.cached = result;
    state.captured = Date.now();
    return result;
  }).finally(() => { state.pending = undefined; });
  return state.pending;
}

export async function handleObservatory(request, segments, device, env = process.env, sample = observe, inspect = inspectService, readFile = readManagedFile, mutate = brokerMutation, writeFile = callFileWriter, describe = brokerActions) {
  const identity = ownerIdentity(device, env);
  if (!identity) return fail(403, 'owner_device_required');
  // Feature disabled unless the deployment deliberately opts in; management has its own independent gate.
  if (env.CHERNOBOG_OBSERVATORY_ENABLED !== '1') return fail(503, 'observatory_disabled');
  const filesEnabled = env.CHERNOBOG_OBSERVATORY_FILES_READ_ENABLED === '1';
  const writesEnabled = filesEnabled && env.CHERNOBOG_OBSERVATORY_FILES_WRITE_ENABLED === '1';
  const fileMutationRoute = segments.length === 5 &&
    ['devices', 'nitro', 'files', 'managed-storage', 'mutate'].every((value, i) => segments[i] === value);
  const fileGrant = [{ identityId: identity.id, identityKind: identity.kind, capability: 'filesystem.manage' }];
  const allowsWrites = writesEnabled && permitsObservatoryCapability(identity, 'filesystem.manage', fileGrant, false);
  if (request.method === 'POST' && fileMutationRoute) {
    if (!allowsWrites) return fail(503, 'file_writes_disabled');
    const input = await readMutationRequest(request, identity.id);
    if (!input) return fail(400, 'invalid_file_mutation');
    if (input.action.startsWith('upload-') && env.CHERNOBOG_OBSERVATORY_LARGE_UPLOAD_ENABLED !== '1') return fail(503, 'large_upload_disabled');
    const result = await writeFile('mutate', input).catch(() => ({ status: 'uncertain' }));
    return result && ['succeeded', 'uncertain'].includes(result.status)
      ? ok(result) : fail(503, 'file_writer_unavailable');
  }
  if (request.method === 'POST' && segments.length === 5 && segments[0] === 'devices' && segments[1] === 'nitro' &&
      ['services', 'containers'].includes(segments[2])) {
    if (env.CHERNOBOG_OBSERVATORY_MANAGEMENT_ENABLED !== '1') return fail(503, 'management_disabled');
    const grants = [{ identityId: identity.id, identityKind: identity.kind, capability: 'services.manage' }];
    if (!permitsObservatoryCapability(identity, 'services.manage', grants, false)) return fail(403, 'capability_required');
    try {
      const target = managementTarget(segments, await sample('nitro'));
      if (!target) return fail(403, 'management_target_restricted');
      const status = await mutate(target, identity.id);
      if (status === 'denied') return fail(403, 'management_not_granted');
      if (status === 'unavailable') return fail(503, 'management_unavailable');
      // Command completion is not proof of the new service state. Never retry internally.
      if (['succeeded', 'failed', 'uncertain'].includes(status)) {
        observations.delete('nitro');
        return ok({ status, stateRecheckRequired: true });
      }
      return fail(503, 'management_unavailable');
    } catch { return fail(503, 'management_unavailable'); }
  }
  if (request.method !== 'GET') return fail(405, 'method_not_allowed');
  const grants = [...readCapabilities, ...(filesEnabled ? ['filesystem.content', 'filesystem.download'] : [])].map(capability => ({ identityId: identity.id, identityKind: identity.kind, capability }));
  const allows = capability => permitsObservatoryCapability(identity, capability, grants, true);
  if (segments.length === 1 && segments[0] === 'devices' && allows('devices.read'))
    return ok({ devices: Object.values(devices).map(({ id, name, type }) => ({ id, name, type, managementEnabled: false })) });
  if (segments.length >= 3 && segments[0] === 'devices' && segments[1] === 'nitro' && segments[2] === 'files' && allows('filesystem.metadata')) {
    if (segments.length === 3) {
      const projection = fileRootProjection();
      if (filesEnabled) {
        try {
          const sample = await readFile('managed-storage', 'metadata', []);
          if (sample?.kind === 'directory') {
            projection.status = 'read_only';
            projection.roots[0] = { ...projection.roots[0], status: 'read_only', readable: true };
            projection.note = 'Only the reviewed managed root is readable. Writes and unlisted paths remain restricted.';
            if (allowsWrites && (await writeFile('probe'))?.status === 'ready') {
              projection.status = 'managed';
              projection.roots[0] = { ...projection.roots[0], status: 'managed', writable: true };
              projection.roots[0].largeUpload = env.CHERNOBOG_OBSERVATORY_LARGE_UPLOAD_ENABLED === '1';
              projection.note = 'Only the reviewed managed root permits bounded operations. Unlisted paths remain restricted.';
            }
          }
        } catch { /* Fail closed. */ }
      }
      return ok(projection);
    }
    if (segments.length < 5) return fail(404, 'file_route_missing');
    if (!filesEnabled) return fail(503, 'files_read_disabled');
    const [, , , root, action, ...tail] = segments;
    const parts = action === 'chunk' ? tail.slice(2) : tail;
    const range = action === 'chunk' ? { offset: /^\d{1,13}$/.test(tail[0] ?? '') ? Number(tail[0]) : -1, revision: tail[1] } : undefined;
    if (root === 'managed-storage' && action === 'recycle' && parts.length === 0) {
      if (!allowsWrites) return fail(503, 'file_writes_disabled');
      const result = await writeFile('recycle').catch(() => null);
      return result ? ok(result) : fail(503, 'file_writer_unavailable');
    }
    if (!['list', 'metadata', 'preview', 'download', 'scan', 'chunk'].includes(action) || !planFilePath(root, parts, action)) return fail(403, 'file_path_restricted');
    if (action === 'chunk' && (!Number.isSafeInteger(range.offset) || range.offset < 0 || range.offset > 2**40 ||
        !(range.revision === '-' && range.offset === 0) && !/^[a-f0-9]{64}$/.test(range.revision ?? ''))) return fail(400, 'invalid_chunk');
    if (action === 'preview' && !allows('filesystem.content')) return fail(403, 'capability_required');
    if (['download', 'chunk'].includes(action) && !allows('filesystem.download')) return fail(403, 'capability_required');
    try {
      const result = action === 'chunk' ? await readFile(root, action, parts, range) : await readFile(root, action, parts);
      return result ? ok(result) : fail(503, 'file_unavailable');
    } catch { return fail(503, 'file_unavailable'); }
  }
  if (segments.length === 5 && segments[0] === 'devices' && segments[1] === 'nitro' && segments[2] === 'services' && segments[4] === 'journal' && allows('services.read')) {
    if (env.CHERNOBOG_OBSERVATORY_JOURNAL_METADATA_ENABLED !== '1') return fail(503, 'journal_disabled');
    try {
      if (!isObservedService(segments[3], await sample('nitro'))) return fail(404, 'service_missing');
      return ok(await inspectJournalEvents(segments[3]));
    } catch { return fail(503, 'journal_unavailable'); }
  }
  if (segments.length === 4 && segments[0] === 'devices' && segments[1] === 'nitro' && segments[2] === 'services' && allows('services.read')) {
    try {
      const observation = await sample('nitro');
      if (observation?.services?.status !== 'observed') return fail(503, 'inventory_unavailable');
      if (!isObservedService(segments[3], observation)) return fail(404, 'service_missing');
      const detail = await inspect(segments[3]);
      if (!detail) return fail(503, 'service_observation_unavailable');
      const history = readServiceHistory(env.CHERNOBOG_OBSERVATORY_HISTORY_DB, 'nitro', segments[3]);
      const actions = env.CHERNOBOG_OBSERVATORY_MANAGEMENT_ENABLED === '1' ? await describe('systemd', segments[3], identity.id) : [];
      const journal = env.CHERNOBOG_OBSERVATORY_JOURNAL_METADATA_ENABLED === '1' ? await inspectJournalEvents(segments[3]) : { status: 'disabled', entries: [] };
      return ok({ ...detail, manageable: actions.length > 0, actions, journal, history: history ?? { status: 'unavailable', observations: [], incidents: [] } });
    } catch { return fail(503, 'service_observation_unavailable'); }
  }
  if (segments.length === 4 && segments[0] === 'devices' && segments[1] === 'nitro' && segments[2] === 'containers' && allows('services.read')) {
    try {
      const observation = await sample('nitro');
      if (observation?.containers?.status !== 'observed') return fail(503, 'inventory_unavailable');
      const id = segments[3];
      const detail = /^[a-f0-9]{64}$/.test(id) && observation.containers.entries.find(entry => entry.id === id);
      if (!detail) return fail(404, 'container_missing');
      const actions = env.CHERNOBOG_OBSERVATORY_MANAGEMENT_ENABLED === '1' ? await describe('docker', id, identity.id) : [];
      const history = readContainerHistory(env.CHERNOBOG_OBSERVATORY_HISTORY_DB, 'nitro', id);
      return ok({ ...detail, manageable: actions.length > 0, actions, observedAt: observation.containers.observedAt, logs: 'unavailable', configuration: 'unavailable', history: history ?? { status: 'unavailable', observations: [], incidents: [] } });
    } catch { return fail(503, 'container_observation_unavailable'); }
  }
  if (segments.length !== 2 || segments[0] !== 'devices' || !Object.hasOwn(devices, segments[1])) return fail(404, 'device_missing');
  if (!readCapabilities.every(allows)) return fail(403, 'capability_required');
  try { return ok({ ...await sample(segments[1]), deviceId: segments[1] }); }
  catch { return fail(503, 'observation_unavailable'); }
}
