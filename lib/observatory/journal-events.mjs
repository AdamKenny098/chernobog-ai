import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
const unavailable = () => ({ status: 'unavailable', entries: [] });
const unitPattern = /^[A-Za-z0-9_][A-Za-z0-9_@.:-]{0,150}\.service$/;
let active = 0;

// Only journal event time and severity. MESSAGE, paths, command lines, and
// arbitrary structured fields never cross the mobile trust boundary.
export function parseJournalEvents(raw) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 128 * 1024) return unavailable();
  const entries = [];
  for (const line of raw.split('\n').slice(-60)) {
    try {
      const event = JSON.parse(line);
      if (!/^[0-7]$/.test(event.PRIORITY ?? '') || !/^\d{1,16}$/.test(event.__REALTIME_TIMESTAMP ?? '')) continue;
      const ms = Number(event.__REALTIME_TIMESTAMP) / 1000;
      if (!Number.isFinite(ms) || ms < 0 || ms > Date.now() + 5000) continue;
      entries.push({ observedAt: new Date(ms).toISOString(), priority: Number(event.PRIORITY) });
    } catch { /* malformed records are not exposed */ }
  }
  return { status: entries.length ? 'metadata_observed' : 'no_accessible_events', entries };
}
export async function inspectJournalEvents(unit) {
  if (process.platform !== 'linux' || !unitPattern.test(unit) || active >= 2) return unavailable();
  active++;
  try {
    const result = await exec('/usr/bin/journalctl', ['--no-pager', '--quiet', '--lines=50', '--output=json',
      '--output-fields=PRIORITY,__REALTIME_TIMESTAMP', '--unit', unit], { timeout: 3500, maxBuffer: 128 * 1024,
      encoding: 'utf8', env: { PATH: '/usr/bin:/bin', LC_ALL: 'C' } });
    return parseJournalEvents(result.stdout);
  } catch { return unavailable(); }
  finally { active--; }
}
