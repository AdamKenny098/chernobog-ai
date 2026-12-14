import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import Database from 'better-sqlite3';

test('independent startup workers migrate one legacy database safely', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'chernobog-concurrency-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'chernobog.db');
  const legacy = new Database(file);
  legacy.exec(`CREATE TABLE messages (id INTEGER PRIMARY KEY, role TEXT NOT NULL, content TEXT NOT NULL, route TEXT, created_at TEXT NOT NULL);
    INSERT INTO messages VALUES (1, 'user', 'preserve this', NULL, '2026-01-01');`);
  legacy.close();
  await Promise.all(Array.from({ length: 5 }, () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', '-e',
      "Promise.all([import('./lib/chernobog/db.ts'), import('./packages/personal-assistance/src/mobile/store.ts')])"
    ], { env: { ...process.env, CHERNOBOG_DATA_DIR: directory }, stdio: ['ignore', 'ignore', 'pipe'] });
    let errors = '';
    child.stderr.on('data', chunk => errors += chunk);
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(errors)));
  })));
  const check = new Database(file, { readonly: true });
  try {
    assert.equal(check.prepare('SELECT content FROM messages WHERE id = 1').get().content, 'preserve this');
    assert.equal(check.prepare("SELECT count(*) AS count FROM pragma_table_info('messages') WHERE name = 'session_id'").get().count, 1);
    assert.equal(check.pragma('integrity_check', { simple: true }), 'ok');
    assert.ok(check.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'personal_assistance_mobile_device'").get());
  } finally { check.close(); }
});
