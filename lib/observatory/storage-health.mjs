import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
const fixedPath = '/var/lib/chernobog-observatory/storage-health.json';
const limit = 16 * 1024;
const physical = /^(?:sd[a-z]{1,6}|nvme\d{1,3}n\d{1,3})$/;
export function parseStorageHealth(raw, now = Date.now()) {
  try {
    if (typeof raw !== 'string' || Buffer.byteLength(raw) > limit) return {};
    const data = JSON.parse(raw);
    const timestamp = Date.parse(data.observedAt);
    if (data.version !== 1 || !Number.isFinite(timestamp) || timestamp > now + 5000 || now - timestamp > 3600000 ||
        !Array.isArray(data.drives) || data.drives.length > 8) return {};
    const results = Object.create(null);
    for (const drive of data.drives) {
      if (!physical.test(drive?.name ?? '') || Object.hasOwn(results, drive.name) ||
          !['passed', 'failed', 'unavailable'].includes(drive.health)) return {};
      results[drive.name] = { status: drive.health, observedAt: data.observedAt, source: 'smartctl_health_check' };
    }
    return results;
  } catch { return {}; }
}
export async function readStorageHealth(path) {
  if (process.platform !== 'linux' || path !== fixedPath) return {};
  let fd;
  try {
    for (const directory of ['/var', '/var/lib', '/var/lib/chernobog-observatory']) {
      const info = await lstat(directory);
      if (!info.isDirectory() || info.uid !== 0 || info.mode & 0o022) return {};
    }
    fd = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const info = await fd.stat();
    if (!info.isFile() || info.uid !== 0 || info.nlink !== 1 || info.mode & 0o022 || info.size > limit) return {};
    const buffer = Buffer.alloc(limit + 1);
    const { bytesRead } = await fd.read(buffer, 0, buffer.length, 0);
    return bytesRead <= limit ? parseStorageHealth(buffer.subarray(0, bytesRead).toString('utf8')) : {};
  } catch { return {}; }
  finally { await fd?.close().catch(() => undefined); }
}
