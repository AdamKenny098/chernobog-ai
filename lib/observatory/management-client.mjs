import { createConnection } from 'node:net';
import { lstat } from 'node:fs/promises';
import { isObservedService } from './service-details.mjs';

const socketPath = '/run/chernobog-observatory-management.sock';
const systemdActions = new Set(['start', 'stop', 'restart', 'enable', 'disable']);
const dockerActions = new Set(['start', 'stop', 'restart']);
let inFlight = false;

export function managementTarget(segments, snapshot) {
  if (segments.length !== 5 || segments[0] !== 'devices' || segments[1] !== 'nitro') return null;
  const [, , type, resource, action] = segments;
  if (type === 'services' && systemdActions.has(action) && isObservedService(resource, snapshot))
    return { kind: 'systemd', resource, action };
  if (type === 'containers' && dockerActions.has(action) && /^[a-f0-9]{64}$/.test(resource) &&
      snapshot?.containers?.status === 'observed' && Array.isArray(snapshot.containers.entries) &&
      snapshot.containers.entries.some(entry => entry.id === resource))
    return { kind: 'docker', resource, action };
  return null;
}

async function brokerRequest(target, actor, description = false) {
  if (process.platform !== 'linux' || inFlight || !/^[a-zA-Z0-9_-]{1,128}$/.test(actor)) return 'unavailable';
  inFlight = true;
  try {
    const root = await lstat('/run');
    const info = await lstat(socketPath);
    if (!root.isDirectory() || root.uid !== 0 || root.mode & 0o022 || !info.isSocket() || info.uid !== 0 || info.mode & 0o007)
      return 'unavailable';
    const request = JSON.stringify({ ...target, actor }) + '\n';
    if (Buffer.byteLength(request) > 4096) return 'unavailable';
    return await new Promise(resolve => {
      let raw = '';
      let sent = false;
      let done = false;
      const connection = createConnection(socketPath);
      function finish(result) {
        if (done) return;
        done = true;
        connection.destroy();
        resolve(result);
      }
      connection.setTimeout(28000, () => finish(sent ? 'uncertain' : 'unavailable'));
      connection.once('connect', () => {
        sent = true;
        connection.write(request);
      });
      connection.on('data', chunk => {
        raw += chunk.toString('utf8');
        if (Buffer.byteLength(raw) > 1024) return finish('uncertain');
        if (!raw.includes('\n')) return;
        try {
          const result = JSON.parse(raw.trim());
          if (description && result.status === 'described' && Array.isArray(result.actions)) {
            const allowed = target.kind === 'systemd' ? systemdActions : dockerActions;
            return finish([...new Set(result.actions.filter(action => allowed.has(action)))]);
          }
          finish(['succeeded', 'denied', 'failed', 'uncertain'].includes(result.status) ? result.status : 'uncertain');
        } catch { finish('uncertain'); }
      });
      connection.once('error', () => finish(sent ? 'uncertain' : 'unavailable'));
      connection.once('end', () => finish(sent ? 'uncertain' : 'unavailable'));
    });
  } catch { return 'unavailable'; }
  finally { inFlight = false; }
}

export async function brokerMutation(target, actor) {
  return brokerRequest(target, actor);
}

export async function brokerActions(kind, resource, actor) {
  if ((kind !== 'systemd' && kind !== 'docker') || typeof resource !== 'string') return [];
  const result = await brokerRequest({ kind, resource, action: 'describe' }, actor, true);
  return Array.isArray(result) ? result : [];
}
