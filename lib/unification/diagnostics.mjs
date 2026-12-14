import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, readdir, statfs, mkdir, rename, writeFile, rm } from 'node:fs/promises';
import { cpus, freemem, totalmem, uptime, networkInterfaces } from 'node:os';
import { dirname, isAbsolute } from 'node:path';
import { randomUUID } from 'node:crypto';
import { readConfig } from './config.mjs';

const run = promisify(execFile);
const commands = { timeout: 2500, maxBuffer: 256 * 1024 };
async function command(program, args) {
  try { return (await run(program, args, commands)).stdout; } catch { return null; }
}

const known = new Set([
  'chernobog.service', 'chernobog-agent-host.service', 'chernobog-overseer.service',
  'chernobog-phone.service', 'chernobog-village.service', 'chernobog-voice.service',
  'chernobog-trade-hall.service', 'chernobog-mobile-updates.service', 'ollama.service',
]);

async function units(user) {
  const scope = user ? ['--user'] : [];
  const output = await command('systemctl', [...scope, 'list-units', '--type=service', '--all', '--no-legend', '--plain', '--no-pager', 'chernobog*', 'ollama.service']);
  if (output === null) return null;
  const rows = output.split('\n').map(line => line.trim().split(/\s+/, 4))
    .filter(([name]) => /^(?:chernobog[\w@.-]*|ollama)\.service$/.test(name));
  return Promise.all(rows.slice(0, 40).map(async ([name, , state, substate]) => {
    const details = await command('systemctl', [...scope, 'show', '-p', 'NRestarts', '-p', 'Result', '-p', 'WorkingDirectory', '-p', 'MainPID', '-p', 'Requires', name]);
    const restarts = details?.match(/^NRestarts=(\d+)$/m);
    const result = details?.match(/^Result=([a-z-]+)$/m);
    const directory = details?.match(/^WorkingDirectory=(\/(?:opt|srv\/apps|home)\/[\w./-]+)$/m);
    const pid = details?.match(/^MainPID=([1-9]\d*)$/m);
    const dependencies = details?.match(/^Requires=(.*)$/m)?.[1].split(' ')
      .filter(unit => known.has(unit)) ?? [];
    const version = directory ? (await command('git', ['-C', directory[1], 'rev-parse', '--short=12', 'HEAD']))?.trim() : null;
    return { directory: directory?.[1] ?? null, version: version && /^[a-f0-9]{7,40}$/.test(version) ? version : null,
      pid: pid ? Number(pid[1]) : null, dependencies, name, scope: user ? 'user' : 'system', state, substate,
      restarts: restarts ? Number(restarts[1]) : null, result: result?.[1] ?? null, registered: known.has(name) };
  }));
}

async function temperatures() {
  const base = '/sys/class/thermal/';
  const zones = await readdir(base).catch(() => []);
  const readings = await Promise.all(zones.filter(name => /^thermal_zone\d+$/.test(name)).map(async name => {
    const raw = await readFile(base + name + '/temp', 'utf8').catch(() => '');
    return /^-?\d+$/.test(raw.trim()) ? { zone: name, celsius: Number(raw.trim()) / 1000 } : null;
  }));
  return readings.filter(Boolean);
}

function cpuTimes() {
  return cpus().reduce(({ idle, total }, { times }) => ({
    idle: idle + times.idle, total: total + Object.values(times).reduce((sum, value) => sum + value, 0),
  }), { idle: 0, total: 0 });
}

let pending;
export async function diagnostics(env = process.env) {
  if (pending) return pending;
  pending = collect(env).finally(() => { pending = undefined; });
  return pending;
}

async function collect(env) {
  const start = cpuTimes();
  const [system, user, fs, sensors, listeners, containerOutput] = await Promise.all([
    units(false), units(true), statfs('/').catch(() => null), temperatures(),
    command('ss', ['-H', '-ltn']), command('docker', ['ps', '--format', '{{.Names}}']),
    new Promise(resolve => setTimeout(resolve, 200)),
  ]);
  const finish = cpuTimes();
  const delta = finish.total - start.total;
  const snapshot = {
    capturedAt: new Date().toISOString(),
    host: {
      cpuPercent: delta > 0 ? Math.round(100 * (1 - (finish.idle - start.idle) / delta)) : null,
      memoryTotalBytes: totalmem(), memoryFreeBytes: freemem(), uptimeSeconds: uptime(),
      storage: fs ? { totalBytes: fs.blocks * fs.bsize, availableBytes: fs.bavail * fs.bsize } : null,
      temperatures: sensors,
      networkInterfaceAvailable: Object.values(networkInterfaces()).flat().some(entry => entry && !entry.internal),
    },
    services: { system, user },
    containers: containerOutput === null ? null : containerOutput.split('\n').filter(name => /^chernobog[\w.-]*$/.test(name)),
    tcpPorts: listeners === null ? null : [...new Set(listeners.trim().split('\n')
      .map(line => Number(line.trim().split(/\s+/)[3]?.match(/:(\d+)$/)?.[1]))
      .filter(port => port > 0 && port <= 65535))].sort((a, b) => a - b),
  };
  const path = env.CHERNOBOG_UNIFICATION_REGISTRY_FILE;
  const previous = path && isAbsolute(path) ? await readFile(path, 'utf8')
    .then(JSON.parse).catch(() => null) : null;
  const config = readConfig(env);
  snapshot.upstreams = await Promise.all(Object.entries(config).map(async ([name, service]) => {
    const path = name === 'village' ? '/api/agents' : '/api/overseer/vault';
    const lastSuccess = previous?.upstreams?.find(entry => entry.name === name)?.lastSuccess ?? null;
    if (!service.origin) return { name, state: 'unconfigured', lastSuccess };
    try {
      const result = await fetch(new URL(path, service.origin), {
        method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(2500), cache: 'no-store',
      });
      const healthy = result.ok || (name === 'overseer' && result.status === 405);
      return { name, state: healthy ? 'reachable' : 'unexpected_status', httpStatus: result.status,
        lastSuccess: healthy ? snapshot.capturedAt : lastSuccess };
    } catch { return { name, state: 'unreachable', lastSuccess }; }
  }));
  const activeProperties = new Map((system ?? []).concat(user ?? []).map(service => [service.name, service.state]));
  for (const service of (system ?? []).concat(user ?? [])) {
    service.dependencyStates = service.dependencies.map(name => ({ name, state: activeProperties.get(name) ?? null }));
  }
  const staleServices = ['system', 'user'].flatMap(scope => {
    const current = snapshot.services[scope];
    if (current === null) return previous?.staleServices?.filter(entry => entry.scope === scope) ?? [];
    const names = new Set(current.map(entry => entry.name));
    const stale = new Map();
    for (const entry of previous?.staleServices ?? []) {
      if (entry.scope === scope && !names.has(entry.name)) stale.set(entry.name, entry);
    }
    for (const entry of previous?.services?.[scope] ?? []) {
      if (!names.has(entry.name)) stale.set(entry.name, { name: entry.name, scope, lastSeen: previous.capturedAt });
    }
    return [...stale.values()].slice(0, 40);
  });
  snapshot.staleServices = staleServices;
  snapshot.warnings = [
    ...staleServices.map(service => ({ type: 'stale_service', name: service.name })),
    ...Object.entries(config).flatMap(([name, service]) => {
      if (!service.origin || snapshot.tcpPorts === null) return [];
      const url = new URL(service.origin);
      const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
      return snapshot.tcpPorts.includes(port) ? [] : [{ type: 'configured_port_not_listening', name, port }];
    }),
    ...(system ?? []).concat(user ?? []).filter(service => !service.registered && service.state === 'active')
      .map(service => ({ type: 'unregistered_service', name: service.name })),
    ...snapshot.upstreams.filter(service => service.state !== 'reachable')
      .map(service => ({ type: service.state, name: service.name })),
  ];
  if (path && isAbsolute(path)) {
    const temp = path + '.' + randomUUID();
    try {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await writeFile(temp, JSON.stringify(snapshot), { mode: 0o600, flag: 'wx' });
      await rename(temp, path);
      snapshot.registryPersisted = true;
    } catch { snapshot.registryPersisted = false; }
    finally { await rm(temp, { force: true }).catch(() => undefined); }
  } else snapshot.registryPersisted = false;
  return snapshot;
}
