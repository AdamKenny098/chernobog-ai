import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { networkInterfaces } from 'node:os';
import { collectHostMetrics } from '../unification/diagnostics.mjs';
import { readBackupReceipt } from './backup-receipt.mjs';
import { readContainerReceipt } from './container-receipt.mjs';
import { observeBackupJobs } from './backup-live.mjs';
import { readStorageHealth } from './storage-health.mjs';

const exec = promisify(execFile);
const maximumRows = 400;
const unitPattern = /^[A-Za-z0-9_@.:-]{1,160}\.service$/;
const safeWord = /^[A-Za-z0-9_.:-]{1,32}$/;
const bytes = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
const available = entries => ({ status: 'observed', entries });
const unavailable = () => ({ status: 'unavailable', entries: [] });

// No client-supplied executable, option, argument or environment.
const commands = Object.freeze({
  units: ['/usr/bin/systemctl', ['list-units', '--type=service', '--all', '--no-legend', '--plain', '--no-pager']],
  installed: ['/usr/bin/systemctl', ['list-unit-files', '--type=service', '--no-legend', '--no-pager']],
  sockets: ['/usr/bin/ss', ['-H', '-lntu']],
  disks: ['/usr/bin/lsblk', ['--bytes', '--json', '--output', 'NAME,TYPE,SIZE,FSTYPE,MOUNTPOINTS,FSAVAIL,FSUSE%,STATE']],
});
export async function collectCommand(key) {
  if (!Object.hasOwn(commands, key) || process.platform !== 'linux') return null;
  const [file, args] = commands[key];
  try {
    return (await exec(file, args, {
      timeout: 3500, maxBuffer: 512 * 1024, encoding: 'utf8',
      env: { PATH: '/usr/bin:/bin', LC_ALL: 'C', SYSTEMD_COLORS: '0' },
    })).stdout;
  } catch { return null; }
}

export function parseServices(units, installed) {
  if (typeof units !== 'string' || typeof installed !== 'string') return unavailable();
  const rows = new Map();
  for (const line of installed.split('\n')) {
    const [name, boot] = line.trim().split(/\s+/);
    if (unitPattern.test(name) && safeWord.test(boot ?? '') && rows.size < maximumRows)
      rows.set(name, { name, boot, state: null, substate: null, manageable: false });
  }
  for (const line of units.split('\n')) {
    const [name, , state, substate] = line.trim().split(/\s+/);
    if (!unitPattern.test(name) || !safeWord.test(state ?? '') || !safeWord.test(substate ?? '')) continue;
    if (!rows.has(name) && rows.size >= maximumRows) continue;
    rows.set(name, { name, boot: rows.get(name)?.boot ?? null, state, substate, manageable: false });
  }
  return available([...rows.values()].sort((a, b) => a.name.localeCompare(b.name)));
}

export function parseListeners(raw) {
  if (typeof raw !== 'string') return unavailable();
  const rows = [];
  for (const line of raw.split('\n')) {
    const [protocol, , , , address] = line.trim().split(/\s+/);
    const port = Number(address?.match(/:(\d+)$/)?.[1]);
    if (['tcp', 'udp'].includes(protocol) && Number.isInteger(port) && port > 0 && port <= 65535)
      rows.push({ protocol, port });
    if (rows.length >= maximumRows) break;
  }
  return available(rows);
}

export function parseStorage(raw) {
  if (typeof raw !== 'string') return unavailable();
  try {
    const blockdevices = JSON.parse(raw).blockdevices;
    if (!Array.isArray(blockdevices)) return unavailable();
    const rows = [];
    function walk(items, parent = null, depth = 0) {
      if (!Array.isArray(items) || depth > 12) return;
      for (const item of items) {
        if (rows.length >= maximumRows) return;
        if (!item || !/^[A-Za-z0-9_.-]{1,128}$/.test(item.name ?? '')) continue;
        const mounts = Array.isArray(item.mountpoints) ? item.mountpoints : [];
        rows.push({ name: item.name, parent, type: safeWord.test(item.type ?? '') ? item.type : null,
          sizeBytes: bytes(item.size), availableBytes: bytes(item.fsavail),
          filesystem: safeWord.test(item.fstype ?? '') ? item.fstype : null,
          // Do not expose protected paths, even as mount metadata.
          mounts: mounts.flatMap(m => typeof m === 'string' && (m === '/' || m === '/srv/storage') ? [m] : []),
          restrictedMountCount: mounts.filter(m => typeof m === 'string' && m !== '/' && m !== '/srv/storage').length,
          usedPercent: /^\d{1,3}%$/.test(item['fsuse%'] ?? '') && parseInt(item['fsuse%']) <= 100 ? parseInt(item['fsuse%']) : null,
          operationalState: safeWord.test(item.state ?? '') ? item.state : null,
          health: null });
        walk(item.children, item.name, depth + 1);
      }
    }
    walk(blockdevices);
    return available(rows);
  } catch { return unavailable(); }
}

export function collectInterfaces(interfaces = networkInterfaces()) {
  return available(Object.entries(interfaces).filter(([name]) => /^[A-Za-z0-9_.:-]{1,32}$/.test(name))
    .slice(0, 100).map(([name, entries]) => ({ name,
      addresses: (entries ?? []).slice(0, 20).map(({ address, family, internal }) => ({ address, family, internal })) })));
}

export async function observeNitro(run = collectCommand, metrics = collectHostMetrics, env = process.env) {
  const [units, installed, sockets, disks, host, backups, containers, liveJobs, health] = await Promise.all([
    run('units'), run('installed'), run('sockets'), run('disks'), metrics().catch(() => null),
    readBackupReceipt(env.CHERNOBOG_OBSERVATORY_BACKUP_RECEIPT),
    readContainerReceipt(env.CHERNOBOG_OBSERVATORY_DOCKER_RECEIPT),
    observeBackupJobs(env),
    readStorageHealth(env.CHERNOBOG_OBSERVATORY_STORAGE_HEALTH_RECEIPT),
  ]);
  const storage = parseStorage(disks);
  for (const entry of storage.entries)
    if (entry.type === 'disk' && Object.hasOwn(health, entry.name)) entry.health = health[entry.name];
  return {
    observedAt: new Date().toISOString(),
    host,
    services: parseServices(units, installed),
    containers,
    storage,
    network: { interfaces: collectInterfaces(), listeners: parseListeners(sockets) },
    backups: { ...backups, liveJobs },
  };
}
