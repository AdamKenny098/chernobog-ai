import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
const properties = new Set(['LoadState', 'Result', 'ExecMainStatus', 'ExecMainExitTimestamp', 'NextElapseUSecRealtime']);
function fields(raw) {
  return new Map(typeof raw === 'string' ? raw.split('\n').flatMap(line => {
    const i = line.indexOf('=');
    return i > 0 && properties.has(line.slice(0, i)) ? [[line.slice(0, i), line.slice(i + 1)]] : [];
  }) : []);
}
function time(value) {
  if (!value || value.length > 80) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}
export function projectBackupJob(service, timer) {
  const s = fields(service), t = fields(timer);
  const lastRun = time(s.get('ExecMainExitTimestamp'));
  const observed = s.get('LoadState') === 'loaded' && lastRun !== null;
  const outcome = observed ? s.get('Result') === 'success' && s.get('ExecMainStatus') === '0' ? 'success' :
    s.has('Result') && s.has('ExecMainStatus') ? 'failure' : 'unknown' : 'unknown';
  return { id: 'homelab-backup', status: observed ? 'observed' : 'unavailable',
    lastRun: observed ? lastRun : null, nextRun: t.get('LoadState') === 'loaded' ? time(t.get('NextElapseUSecRealtime')) : null,
    outcome, coverage: [], recoveryVerified: false };
}
export async function observeBackupJobs() {
  if (process.platform !== 'linux') return [];
  const query = async (unit, selected) => {
    try {
      return (await exec('/usr/bin/systemctl', ['show', '--no-pager', ...selected.flatMap(p => ['--property', p]), '--', unit],
        { timeout: 3500, maxBuffer: 8192, encoding: 'utf8', env: { PATH: '/usr/bin:/bin', LC_ALL: 'C', TZ: 'UTC' } })).stdout;
    } catch { return null; }
  };
  const [service, timer] = await Promise.all([
    query('homelab-backup.service', ['LoadState', 'Result', 'ExecMainStatus', 'ExecMainExitTimestamp']),
    query('homelab-backup.timer', ['LoadState', 'NextElapseUSecRealtime']),
  ]);
  return [projectBackupJob(service, timer)];
}
