import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { initHistory, recordServiceObservations, serviceHistory } from './service-history.mjs';
const start = Date.parse('2026-12-28T15:00:00Z');
const snapshot = (time, state, status = 'observed') => ({
  observedAt: new Date(time).toISOString(), services: { status, entries: [{ name: 'docker.service', state, description: 'secret' }] },
});
test('real SQLite history stores bounded state observations and transitions, not fabricated uptime', () => {
  const db = new Database(':memory:');
  try {
    initHistory(db);
    assert.equal(recordServiceObservations(db, 'nitro', snapshot(start, 'active'), start), true);
    recordServiceObservations(db, 'nitro', snapshot(start + 30000, 'failed'), start + 30000);
    recordServiceObservations(db, 'nitro', snapshot(start + 60000, 'active'), start + 60000);
    recordServiceObservations(db, 'nitro', snapshot(start + 20000, 'inactive'), start + 60000);
    assert.equal(recordServiceObservations(db, 'nitro', snapshot(start + 90000, 'failed', 'unavailable'), start + 90000), false);
    const history = serviceHistory(db, 'nitro', 'docker.service');
    assert.equal(history.status, 'observed');
    assert.deepEqual(history.observations.map(row => row.state), ['failed', 'active']);
    assert.deepEqual(history.incidents.map(row => [row.previous, row.state]), [['active', 'failed'], ['failed', 'active']]);
    assert.equal(JSON.stringify(history).includes('secret'), false);
    assert.equal(serviceHistory(db, 'other', 'docker.service').status, 'no_observations');
  } finally { db.close(); }
});
test('retention drops old sampled history and unknown states cannot create incidents', () => {
  const db = new Database(':memory:');
  try {
    initHistory(db);
    recordServiceObservations(db, 'nitro', snapshot(start, 'active'), start);
    const later = start + 8 * 86400000;
    recordServiceObservations(db, 'nitro', snapshot(later, 'unknown'), later);
    assert.equal(serviceHistory(db, 'nitro', 'docker.service').status, 'no_observations');
    assert.equal(serviceHistory(db, 'nitro', '../etc'), null);
  } finally { db.close(); }
});

