import Database from 'better-sqlite3';
import { constants, closeSync, lstatSync, openSync } from 'node:fs';

const historyPath = '/var/lib/chernobog-observatory-state/history.sqlite';
const unitPattern = /^[A-Za-z0-9_][A-Za-z0-9_@.:-]{0,150}\.service$/;
const states = new Set(['active', 'inactive', 'failed', 'activating', 'deactivating', 'reloading', 'maintenance', 'refreshing']);
const windowMs = 7 * 86400 * 1000;
const bucketMs = 60 * 1000;

export function initHistory(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS service_observation (
      device TEXT NOT NULL, unit TEXT NOT NULL, bucket INTEGER NOT NULL,
      observed INTEGER NOT NULL, state TEXT NOT NULL,
      PRIMARY KEY (device, unit, bucket)
    );
    CREATE INDEX IF NOT EXISTS observation_time ON service_observation(observed);
    CREATE TABLE IF NOT EXISTS service_transition (
      device TEXT NOT NULL, unit TEXT NOT NULL, observed INTEGER NOT NULL,
      previous TEXT NOT NULL, state TEXT NOT NULL,
      PRIMARY KEY (device, unit, observed)
    );
    CREATE INDEX IF NOT EXISTS transition_time ON service_transition(observed);
    CREATE TABLE IF NOT EXISTS container_observation (
      device TEXT NOT NULL, id TEXT NOT NULL, bucket INTEGER NOT NULL,
      observed INTEGER NOT NULL, state TEXT NOT NULL, cpu REAL, memory INTEGER,
      PRIMARY KEY (device, id, bucket)
    );
    CREATE INDEX IF NOT EXISTS container_time ON container_observation(observed);
  `);
}
const containerStates = new Set(['created', 'running', 'paused', 'restarting', 'removing', 'exited', 'dead']);
const containerId = /^[a-f0-9]{64}$/;
export function recordContainerObservations(db, device, snapshot, now = Date.now()) {
  const source = snapshot?.containers;
  const observed = Date.parse(source?.observedAt);
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(device) || source?.status !== 'observed' ||
      !Array.isArray(source.entries) || source.entries.length > 200 ||
      !Number.isFinite(observed) || observed > now + 5000 || now - observed > 180000) return false;
  const sample = db.prepare(`INSERT INTO container_observation(device,id,bucket,observed,state,cpu,memory) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(device,id,bucket) DO UPDATE SET observed=excluded.observed,state=excluded.state,cpu=excluded.cpu,memory=excluded.memory
    WHERE excluded.observed > container_observation.observed`);
  db.transaction(() => {
    for (const e of source.entries) {
      if (!containerId.test(e?.id ?? '') || !containerStates.has(e.state)) continue;
      sample.run(device, e.id, Math.floor(observed / bucketMs), observed, e.state,
        typeof e.cpuPercent === 'number' && Number.isFinite(e.cpuPercent) && e.cpuPercent >= 0 && e.cpuPercent <= 100000 ? e.cpuPercent : null,
        Number.isSafeInteger(e.memoryBytes) && e.memoryBytes >= 0 ? e.memoryBytes : null);
    }
    db.prepare('DELETE FROM container_observation WHERE observed < ?').run(now - windowMs);
    db.exec('DELETE FROM container_observation WHERE rowid IN (SELECT rowid FROM container_observation ORDER BY observed DESC,rowid DESC LIMIT -1 OFFSET 25000)');
  })();
  return true;
}
export function containerHistory(db, device, id) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(device) || !containerId.test(id)) return null;
  const observations = db.prepare('SELECT observed,state,cpu,memory FROM container_observation WHERE device=? AND id=? ORDER BY observed DESC LIMIT 120')
    .all(device, id).reverse().map(e => ({ observedAt: new Date(e.observed).toISOString(), state: e.state, cpuPercent: e.cpu, memoryBytes: e.memory }));
  return { status: observations.length ? 'observed' : 'no_observations', observations,
    incidents: observations.slice(1).flatMap((e, i) => e.state !== observations[i].state ? [{ observedAt: e.observedAt, previous: observations[i].state, state: e.state }] : []),
    note: 'Sampled receipt history, not continuous monitoring.' };
}

export function recordServiceObservations(db, device, snapshot, now = Date.now()) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(device) || snapshot?.services?.status !== 'observed' ||
      !Array.isArray(snapshot.services.entries) || snapshot.services.entries.length > 400) return false;
  const observed = Date.parse(snapshot.observedAt);
  if (!Number.isFinite(observed) || observed > now + 5000 || observed < now - windowMs) return false;
  const bucket = Math.floor(observed / bucketMs);
  const previous = db.prepare('SELECT state, observed FROM service_observation WHERE device = ? AND unit = ? ORDER BY bucket DESC LIMIT 1');
  const sample = db.prepare(`INSERT INTO service_observation(device, unit, bucket, observed, state) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(device,unit,bucket) DO UPDATE SET observed=excluded.observed,state=excluded.state
    WHERE excluded.observed > service_observation.observed`);
  const change = db.prepare('INSERT OR IGNORE INTO service_transition(device,unit,observed,previous,state) VALUES (?,?,?,?,?)');
  db.transaction(() => {
    for (const entry of snapshot.services.entries) {
      if (!unitPattern.test(entry?.name ?? '') || !states.has(entry?.state)) continue;
      const last = previous.get(device, entry.name);
      if (last && observed <= last.observed) continue;
      if (last && last.state !== entry.state) change.run(device, entry.name, observed, last.state, entry.state);
      sample.run(device, entry.name, bucket, observed, entry.state);
    }
    db.prepare('DELETE FROM service_observation WHERE observed < ?').run(now - windowMs);
    db.prepare('DELETE FROM service_transition WHERE observed < ?').run(now - windowMs);
    // Hard caps bound storage even if the machine reports many units.
    db.exec(`DELETE FROM service_observation WHERE rowid IN
      (SELECT rowid FROM service_observation ORDER BY observed DESC,rowid DESC LIMIT -1 OFFSET 50000);
      DELETE FROM service_transition WHERE rowid IN
      (SELECT rowid FROM service_transition ORDER BY observed DESC,rowid DESC LIMIT -1 OFFSET 10000);`);
  })();
  return true;
}

const iso = value => new Date(value).toISOString();
export function serviceHistory(db, device, unit) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(device) || !unitPattern.test(unit)) return null;
  const observations = db.prepare('SELECT observed,state FROM service_observation WHERE device=? AND unit=? ORDER BY observed DESC LIMIT 120')
    .all(device, unit).reverse().map(row => ({ observedAt: iso(row.observed), state: row.state }));
  const incidents = db.prepare('SELECT observed,previous,state FROM service_transition WHERE device=? AND unit=? ORDER BY observed DESC LIMIT 100')
    .all(device, unit).reverse().map(row => ({ observedAt: iso(row.observed), previous: row.previous, state: row.state }));
  return { status: observations.length ? 'observed' : 'no_observations',
    observations, incidents, note: 'Point-in-time samples and observed state changes; not continuous uptime or a complete incident log.' };
}

function openHistory(path) {
  if (process.platform !== 'linux' || path !== historyPath || process.geteuid() === 0) return null;
  for (const directory of ['/var', '/var/lib']) {
    const info = lstatSync(directory);
    if (!info.isDirectory() || info.uid !== 0 || info.mode & 0o022) return null;
  }
  const directory = lstatSync('/var/lib/chernobog-observatory-state');
  if (!directory.isDirectory() || directory.uid !== process.geteuid() || directory.mode & 0o077) return null;
  try {
    closeSync(openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600));
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const info = lstatSync(path);
  if (!info.isFile() || info.uid !== process.geteuid() || info.nlink !== 1 || info.mode & 0o077) return null;
  const db = new Database(path, { timeout: 500 });
  try { initHistory(db); return db; }
  catch (error) { db.close(); throw error; }
}

export function persistServiceHistory(path, device, snapshot) {
  let db;
  try {
    db = openHistory(path);
    if (!db) return false;
    const services = recordServiceObservations(db, device, snapshot);
    const containers = recordContainerObservations(db, device, snapshot);
    return services || containers;
  } catch { return false; }
  finally { db?.close(); }
}
export function readContainerHistory(path, device, id) {
  let db;
  try { db = openHistory(path); return db ? containerHistory(db, device, id) : null; }
  catch { return null; }
  finally { db?.close(); }
}

export function readServiceHistory(path, device, unit) {
  let db;
  try {
    db = openHistory(path);
    return db ? serviceHistory(db, device, unit) : null;
  } catch { return null; }
  finally { db?.close(); }
}
