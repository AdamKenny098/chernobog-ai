import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';

const receiptPath = '/var/lib/chernobog-observatory/docker-receipt.json';
const limit = 128 * 1024;
const unavailable = () => ({ status: 'unavailable', entries: [] });
const idPattern = /^[a-f0-9]{64}$/;
const namePattern = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const states = new Set(['created', 'running', 'paused', 'restarting', 'removing', 'exited', 'dead']);
const number = (n, max) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max ? n : null;

export function parseContainerReceipt(raw, now = Date.now()) {
  try {
    if (typeof raw !== 'string' || Buffer.byteLength(raw) > limit) return unavailable();
    const receipt = JSON.parse(raw);
    const observed = Date.parse(receipt.observedAt);
    if (receipt.version !== 1 || typeof receipt.observedAt !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(receipt.observedAt) ||
        !Number.isFinite(observed) || observed > now + 5000 || now - observed > 180000 ||
        !Array.isArray(receipt.containers) || receipt.containers.length > 200) return unavailable();
    const seen = new Set();
    const entries = [];
    for (const container of receipt.containers) {
      if (!idPattern.test(container?.id ?? '') || !namePattern.test(container?.name ?? '') ||
          !states.has(container?.state) || seen.has(container.id)) return unavailable();
      seen.add(container.id);
      entries.push({ id: container.id, name: container.name, state: container.state,
        cpuPercent: number(container.cpuPercent, 100000), memoryPercent: number(container.memoryPercent, 100),
        memoryBytes: number(container.memoryBytes, Number.MAX_SAFE_INTEGER),
        pids: Number.isSafeInteger(container.pids) ? number(container.pids, 10000000) : null,
        restartCount: Number.isSafeInteger(container.restartCount) ? number(container.restartCount, 10000000) : null,
        restartPolicy: ['no', 'always', 'unless-stopped', 'on-failure'].includes(container.restartPolicy) ? container.restartPolicy : null,
        startedAt: typeof container.startedAt === 'string' && /^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(container.startedAt) &&
          Number.isFinite(Date.parse(container.startedAt)) && Date.parse(container.startedAt) <= observed ? container.startedAt : null,
        health: ['none', 'starting', 'healthy', 'unhealthy'].includes(container.health) ? container.health : null,
        manageable: false });
    }
    return { status: 'observed', observedAt: receipt.observedAt, entries };
  } catch { return unavailable(); }
}

export async function readContainerReceipt(path) {
  if (process.platform !== 'linux' || path !== receiptPath) return unavailable();
  let handle;
  try {
    for (const directory of ['/var', '/var/lib', '/var/lib/chernobog-observatory']) {
      const info = await lstat(directory);
      if (!info.isDirectory() || info.uid !== 0 || (info.mode & 0o022) !== 0) return unavailable();
    }
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const info = await handle.stat();
    if (!info.isFile() || info.uid !== 0 || info.nlink !== 1 || (info.mode & 0o022) !== 0 || info.size > limit)
      return unavailable();
    const buffer = Buffer.alloc(limit + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return bytesRead > limit ? unavailable() : parseContainerReceipt(buffer.subarray(0, bytesRead).toString('utf8'));
  } catch { return unavailable(); }
  finally { await handle?.close().catch(() => undefined); }
}
