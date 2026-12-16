import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, isAbsolute } from 'node:path';
import { collectHostMetrics } from './diagnostics.mjs';

const minuteMs = 60_000;
const retentionMs = 24 * 60 * minuteMs;

export async function readNetworkCounters(device) {
  if (!device || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,14}$/.test(device) || device === 'lo') return null;
  try {
    const counters = await Promise.all(['rx_bytes', 'tx_bytes'].map(async name => {
      const reading = (await readFile('/sys/class/net/' + device + '/statistics/' + name, 'utf8')).trim();
      const value = Number(reading);
      if (!/^\d+$/.test(reading) || !Number.isSafeInteger(value)) throw new Error('Invalid network counter');
      return value;
    }));
    return { receivedBytes: counters[0], sentBytes: counters[1] };
  } catch { return null; }
}

const percentage = value => Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
const byteCount = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const usedPercent = (total, available) => total > 0 && byteCount(available) !== null
  ? percentage(100 - (available / total) * 100) : null;

export function recordTelemetry(file, host, observedAt) {
  const values = {
    cpuPercent: percentage(host.cpuPercent),
    memoryPercent: usedPercent(host.memoryTotalBytes, host.memoryFreeBytes),
    storagePercent: usedPercent(host.storage?.totalBytes, host.storage?.availableBytes),
    receivedBytes: byteCount(host.networkCounters?.receivedBytes),
    sentBytes: byteCount(host.networkCounters?.sentBytes),
  };
  const current = {
    ...values,
    uptimeSeconds: Number.isFinite(host.uptimeSeconds) && host.uptimeSeconds >= 0 ? host.uptimeSeconds : null,
    networkInterfaceAvailable: typeof host.networkInterfaceAvailable === 'boolean' ? host.networkInterfaceAvailable : null,
  };
  if (!file || !isAbsolute(file)) return { storage: 'disabled', observedAt, current, samples: [] };
  const time = Date.parse(observedAt);
  if (!Number.isFinite(time)) return { storage: 'unavailable', observedAt, current, samples: [] };
  const bucket = Math.floor(time / minuteMs);
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    const db = new Database(file, { timeout: 1000 });
    try {
      db.exec(`CREATE TABLE IF NOT EXISTS persona_telemetry (
        minute INTEGER PRIMARY KEY,
        captured INTEGER NOT NULL,
        cpuPercent REAL,
        memoryPercent REAL,
        storagePercent REAL,
        receivedBytes INTEGER,
        sentBytes INTEGER
      )`);
      const history = db.transaction(() => {
        db.prepare(`INSERT INTO persona_telemetry VALUES (
          @bucket, @time, @cpuPercent, @memoryPercent, @storagePercent, @receivedBytes, @sentBytes
        ) ON CONFLICT(minute) DO NOTHING`).run({ ...values, bucket, time });
        db.prepare('DELETE FROM persona_telemetry WHERE captured < ?').run(time - retentionMs);
        return db.prepare(`SELECT captured, cpuPercent, memoryPercent, storagePercent, receivedBytes, sentBytes
          FROM persona_telemetry WHERE captured BETWEEN ? AND ? ORDER BY minute`).all(time - retentionMs, time);
      }).immediate();
      return { storage: 'available', observedAt, current,
        samples: history.map(({ captured, ...metrics }) => ({ observedAt: new Date(captured).toISOString(), ...metrics })) };
    } finally { db.close(); }
  } catch { return { storage: 'unavailable', observedAt, current, samples: [] }; }
}

export async function capturePersonaTelemetry(env = process.env) {
  const [host, networkCounters] = await Promise.all([
    collectHostMetrics(),
    readNetworkCounters(env.CHERNOBOG_PERSONA_NETWORK_INTERFACE),
  ]);
  return recordTelemetry(env.CHERNOBOG_PERSONA_TELEMETRY_FILE,
    { ...host, networkCounters }, new Date().toISOString());
}
