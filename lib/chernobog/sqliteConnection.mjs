import Database from 'better-sqlite3';

export function openChernobogDatabase(file) {
  const db = new Database(file, { timeout: 5000 });
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        if (db.pragma('journal_mode', { simple: true }) !== 'wal') {
          if (db.pragma('journal_mode = WAL', { simple: true }) !== 'wal') throw new Error('WAL mode unavailable');
        }
        return db;
      } catch (error) {
        if (!String(error?.code).startsWith('SQLITE_BUSY') || attempt >= 4) throw error;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * (attempt + 1));
      }
    }
  } catch (error) {
    db.close();
    throw error;
  }
}
