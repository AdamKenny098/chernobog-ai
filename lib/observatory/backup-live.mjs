import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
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
const tradePath = '/var/lib/chernobog-observatory/trade-hall-backup-live.json';
const iso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value) && Number.isFinite(Date.parse(value)) ? value : null;
const unavailableTrade = () => ({ id: 'trade-hall-backup', status: 'unavailable', lastRun: null, nextRun: null,
  outcome: 'unknown', coverage: [], recoveryVerified: false });
export function parseTradeHallLive(raw, now = Date.now()) {
  try {
    if (typeof raw !== 'string' || Buffer.byteLength(raw) > 8192) return unavailableTrade();
    const receipt = JSON.parse(raw), at = Date.parse(iso(receipt.observedAt) ?? '');
    if (receipt.version !== 1 || !Number.isFinite(at) || at > now + 5000 || now - at > 180000 || receipt.job?.id !== 'trade-hall-backup')
      return unavailableTrade();
    const last = iso(receipt.job.lastRun);
    if (receipt.job.status !== 'observed' || !last || Date.parse(last) > at + 5000) return unavailableTrade();
    return { ...unavailableTrade(), status: 'observed', lastRun: last, nextRun: iso(receipt.job.nextRun),
      outcome: ['success', 'failure'].includes(receipt.job.outcome) ? receipt.job.outcome : 'unknown', observedAt: receipt.observedAt };
  } catch { return unavailableTrade(); }
}
async function readTradeHallLive(path) {
  if (process.platform !== 'linux' || path !== tradePath) return unavailableTrade();
  let fd;
  try {
    for (const dir of ['/var', '/var/lib', '/var/lib/chernobog-observatory']) {
      const info = await lstat(dir);
      if (!info.isDirectory() || info.uid !== 0 || info.mode & 0o022) return unavailableTrade();
    }
    fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const info = await fd.stat();
    if (!info.isFile() || info.uid !== 0 || info.nlink !== 1 || info.mode & 0o022 || info.size > 8192) return unavailableTrade();
    const data = Buffer.alloc(8193);
    const { bytesRead } = await fd.read(data, 0, data.length, 0);
    return parseTradeHallLive(data.subarray(0, bytesRead).toString('utf8'));
  } catch { return unavailableTrade(); }
  finally { await fd?.close().catch(() => undefined); }
}
export async function observeBackupJobs(env = process.env) {
  if (process.platform !== 'linux') return [];
  const query = async (unit, selected) => {
    try {
      return (await exec('/usr/bin/systemctl', ['show', '--no-pager', ...selected.flatMap(p => ['--property', p]), '--', unit],
        { timeout: 3500, maxBuffer: 8192, encoding: 'utf8', env: { PATH: '/usr/bin:/bin', LC_ALL: 'C', TZ: 'UTC' } })).stdout;
    } catch { return null; }
  };
  const [service, timer, trade] = await Promise.all([
    query('homelab-backup.service', ['LoadState', 'Result', 'ExecMainStatus', 'ExecMainExitTimestamp']),
    query('homelab-backup.timer', ['LoadState', 'NextElapseUSecRealtime']),
    readTradeHallLive(env.CHERNOBOG_OBSERVATORY_TRADE_HALL_BACKUP_RECEIPT),
  ]);
  return [projectBackupJob(service, timer), trade];
}
