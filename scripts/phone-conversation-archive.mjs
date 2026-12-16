import { DatabaseSync } from 'node:sqlite';
import { closeSync, lstatSync, openSync } from 'node:fs';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

export const isPhoneSessionId = value => typeof value === 'string' && /^(?:sensory-)?[a-f0-9-]{36}$/.test(value);
const maxLegacyBytes = 2 * 1024 * 1024;

export function openPhoneConversationArchive(file) {
  if (!file) return null;
  if (!isAbsolute(file)) throw new Error('An absolute conversation archive path is required');
  try { closeSync(openSync(file, 'ax', 0o600)); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const metadata = lstatSync(file);
  if (!metadata.isFile() || (metadata.mode & 0o077) !== 0) throw new Error('Conversation archive requires a private file');
  const db = new DatabaseSync(file);
  try {
    db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS phone_conversation_turns (
      session TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      message TEXT NOT NULL,
      recorded TEXT,
      PRIMARY KEY (session, sequence)
    )`);
    const head = db.prepare('SELECT COALESCE(MAX(sequence), 0) AS sequence FROM phone_conversation_turns WHERE session = ?');
    const insert = db.prepare('INSERT INTO phone_conversation_turns (session, sequence, message, recorded) VALUES (?, ?, ?, ?)');
    const recent = db.prepare(`SELECT message FROM phone_conversation_turns
      WHERE session = ? ORDER BY sequence DESC LIMIT 26`);
    const search = db.prepare(`SELECT sessions.session AS id, MAX(sessions.recorded) AS lastRecordedAt
       FROM phone_conversation_turns AS sessions
       GROUP BY sessions.session
       HAVING ? = '' OR MAX(instr(lower(json_extract(sessions.message, '$.content')), lower(?))) > 0
       ORDER BY lastRecordedAt DESC, id LIMIT 41 OFFSET ?`);
    const page = db.prepare(`SELECT sequence, message, recorded FROM phone_conversation_turns
      WHERE session = ? AND sequence < ? ORDER BY sequence DESC LIMIT 41`);
    function write(session, legacy, added) {
      db.exec('BEGIN IMMEDIATE');
      try {
        let { sequence } = head.get(session);
        if (sequence === 0) {
          for (const turn of legacy) insert.run(session, ++sequence, JSON.stringify(turn), null);
        }
        const time = new Date().toISOString();
        for (const turn of added) insert.run(session, ++sequence, JSON.stringify(turn), time);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
    return {
      restore(session, legacy) { write(session, legacy, []); },
      append(session, turns) { write(session, [], turns); },
      recent(session) { return recent.all(session).reverse().map(({ message }) => JSON.parse(message)); },
      search(query, offset) {
        const rows = search.all(query, query, offset);
        return { sessions: rows.slice(0, 40), nextOffset: rows.length > 40 ? offset + 40 : null };
      },
      page(session, before) {
        const rows = page.all(session, before);
        const turns = rows.slice(0, 40).reverse().map(({ sequence, message, recorded }) => {
          const { role, content } = JSON.parse(message);
          return { sequence, role, content, recordedAt: recorded };
        });
        return { turns, nextBefore: rows.length > 40 ? turns[0].sequence : null };
      },
      close() { db.close(); },
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

export async function readLegacyPhoneTurns(directory, session) {
  if (!isPhoneSessionId(session)) throw new RangeError('Invalid conversation identifier');
  const filename = join(directory, session + '.json');
  try {
    const file = await lstat(filename);
    if (!file.isFile() || file.size > maxLegacyBytes) throw new Error('Unsupported conversation file');
    const turns = JSON.parse(await readFile(filename, 'utf8'));
    if (!Array.isArray(turns) || turns.some(turn => !['user', 'assistant'].includes(turn?.role) || typeof turn.content !== 'string')) {
      throw new Error('Unsupported conversation records');
    }
    return turns;
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

export async function importPhoneConversationArchive(directory, archive) {
  const entries = await readdir(directory, { withFileTypes: true });
  let imported = 0;
  let unreadable = 0;
  for (const entry of entries) {
    const session = entry.name.slice(0, -5);
    if (!entry.isFile() || !entry.name.endsWith('.json') || !isPhoneSessionId(session)) continue;
    try {
      const turns = await readLegacyPhoneTurns(directory, session);
      if (turns.length) { archive.restore(session, turns); imported++; }
    } catch { unreadable++; }
  }
  return { imported, unreadable };
}
