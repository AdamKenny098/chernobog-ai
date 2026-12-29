import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { uptime } from 'node:os';

const exec = promisify(execFile);
const unitPattern = /^[A-Za-z0-9_][A-Za-z0-9_@.:-]{0,150}\.service$/;
const properties = ['ActiveState', 'SubState', 'UnitFileState', 'Result', 'MainPID', 'NRestarts',
  'CPUUsageNSec', 'MemoryCurrent', 'TasksCurrent', 'ActiveEnterTimestampMonotonic', 'Requires', 'Wants',
  'MemoryMax', 'TasksMax', 'CPUQuotaPerSecUSec', 'NoNewPrivileges', 'ProtectSystem', 'ProtectHome', 'Restart'];
const count = value => /^\d+$/.test(value ?? '') && Number.isSafeInteger(Number(value)) ? Number(value) : null;
const state = value => /^[a-zA-Z0-9_-]{1,32}$/.test(value ?? '') ? value : null;
const dependencies = value => (value ?? '').split(/\s+/).filter(name => unitPattern.test(name)).slice(0, 100);

export function parseServiceDetails(raw, name, bootSeconds) {
  if (typeof raw !== 'string' || !unitPattern.test(name)) return null;
  const entries = new Map();
  for (const line of raw.split('\n')) {
    const equal = line.indexOf('=');
    if (equal < 1) continue;
    const field = line.slice(0, equal);
    if (properties.includes(field)) entries.set(field, line.slice(equal + 1));
  }
  const active = state(entries.get('ActiveState'));
  if (!active) return null;
  const entered = count(entries.get('ActiveEnterTimestampMonotonic'));
  const runningFor = active === 'active' && entered > 0 && Number.isFinite(bootSeconds) && bootSeconds >= entered / 1e6
    ? Math.floor(bootSeconds - entered / 1e6) : null;
  return {
    name, observedAt: new Date().toISOString(),
    state: active, substate: state(entries.get('SubState')), boot: state(entries.get('UnitFileState')),
    result: state(entries.get('Result')), pid: count(entries.get('MainPID')) || null, restarts: count(entries.get('NRestarts')),
    cpuTimeNanoseconds: count(entries.get('CPUUsageNSec')), memoryBytes: count(entries.get('MemoryCurrent')),
    tasks: count(entries.get('TasksCurrent')), uptimeSeconds: runningFor,
    dependencies: { requires: dependencies(entries.get('Requires')), wants: dependencies(entries.get('Wants')) },
    manageable: false, logs: 'unavailable', configuration: { status: 'safe_properties_only',
      memoryMaxBytes: count(entries.get('MemoryMax')), tasksMax: count(entries.get('TasksMax')),
      cpuQuota: count(entries.get('CPUQuotaPerSecUSec')), noNewPrivileges: state(entries.get('NoNewPrivileges')),
      protectSystem: state(entries.get('ProtectSystem')), protectHome: state(entries.get('ProtectHome')), restartPolicy: state(entries.get('Restart')) },
    incidentHistory: 'unavailable',
  };
}

let activeReads = 0;
export async function inspectService(name) {
  if (process.platform !== 'linux' || !unitPattern.test(name) || activeReads >= 2) return null;
  activeReads++;
  try {
    const output = await exec('/usr/bin/systemctl', [
      'show', '--no-pager', ...properties.flatMap(property => ['--property', property]), '--', name,
    ], { timeout: 3500, maxBuffer: 128 * 1024, encoding: 'utf8',
      env: { PATH: '/usr/bin:/bin', LC_ALL: 'C', SYSTEMD_COLORS: '0' } });
    return parseServiceDetails(output.stdout, name, uptime());
  } catch { return null; }
  finally { activeReads--; }
}

export function isObservedService(name, snapshot) {
  return unitPattern.test(name) && snapshot?.services?.status === 'observed' &&
    Array.isArray(snapshot.services.entries) && snapshot.services.entries.some(entry => entry.name === name);
}
