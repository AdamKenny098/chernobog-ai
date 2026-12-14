import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';

export function recipeInput(value) {
  function text(input, max) {
    if (typeof input !== 'string' || !input.trim() || input.trim().length > max) throw new RangeError('Invalid recipe');
    return input.trim();
  }
  function lines(input) {
    if (!Array.isArray(input) || input.length < 1 || input.length > 100) throw new RangeError('Invalid recipe');
    return input.map(line => text(line, 1000));
  }
  return { title: text(value?.title, 140), ingredients: lines(value?.ingredients), steps: lines(value?.steps) };
}

export function cookbook(file, method, id, input) {
  if (!file || !isAbsolute(file)) throw new Error('Cookbook storage is unavailable');
  const recipe = method === 'POST' || method === 'PUT' ? recipeInput(input) : null;
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new Database(file, { timeout: 3000 });
  try {
    db.exec('CREATE TABLE IF NOT EXISTS recipes (id TEXT PRIMARY KEY, title TEXT NOT NULL, ingredients TEXT NOT NULL, steps TEXT NOT NULL)');
    const unpack = row => row && { ...row, ingredients: JSON.parse(row.ingredients), steps: JSON.parse(row.steps) };
    if (method === 'GET') return id ? unpack(db.prepare('SELECT * FROM recipes WHERE id = ?').get(id)) :
      { recipes: db.prepare('SELECT id, title FROM recipes ORDER BY title COLLATE NOCASE, id').all() };
    if (method === 'DELETE') return db.prepare('DELETE FROM recipes WHERE id = ?').run(id).changes ? { id } : null;
    const target = id || randomUUID();
    const values = [recipe.title, JSON.stringify(recipe.ingredients), JSON.stringify(recipe.steps), target];
    const result = method === 'POST' ?
      db.prepare('INSERT INTO recipes (title, ingredients, steps, id) VALUES (?, ?, ?, ?)').run(...values) :
      db.prepare('UPDATE recipes SET title = ?, ingredients = ?, steps = ? WHERE id = ?').run(...values);
    return result.changes ? { id: target, ...recipe } : null;
  } finally { db.close(); }
}
