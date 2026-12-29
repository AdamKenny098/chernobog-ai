import test from 'node:test';
import assert from 'node:assert/strict';
import { fileRootProjection, planFilePath } from './file-policy.mjs';

test('only an explicitly named candidate root and bounded logical path are planned', () => {
  assert.deepEqual(planFilePath('managed-storage', ['Projects', 'readme.txt'], 'preview')?.components, ['Projects', 'readme.txt']);
  assert.equal(planFilePath('/root', ['readme.txt'], 'list'), null);
  assert.equal(planFilePath('managed-storage', [], 'purge'), null);
  assert.equal(planFilePath('managed-storage', [], 'list')?.mutation, false);
  assert.equal(planFilePath('managed-storage', [], 'list')?.rootPath, '/srv/chernobog-observatory');
  assert.equal(planFilePath('/srv/storage/observatory', [], 'list'), null);
  assert.equal(planFilePath('managed-storage', ['Projects'], 'trash')?.mutation, true);
  assert.equal(planFilePath('managed-storage', ['Projects'], 'shell'), null);
  assert.equal(planFilePath('managed-storage', Array(33).fill('a'), 'list'), null);
  assert.equal(planFilePath('managed-storage', Array(9).fill('a'.repeat(128)), 'list'), null);
});
test('traversal variants and protected name classes are rejected at policy boundary', () => {
  for (const candidate of ['..', '.', '/etc', 'a/b', 'a\\b', '%2e%2e', 'C:drive', 'a\u0000b',
    '.env', '.ssh', 'server.key', 'release.jks', 'db.sqlite3', 'access-token.txt', 'private keys', 'credentials.json',
    'application-state', 'file.', 'file ', 'backup.zip'])
    assert.equal(planFilePath('managed-storage', [candidate], 'preview'), null, candidate);
});
test('projection never asserts filesystem permission or exposes hidden directory children', () => {
  const projection = fileRootProjection();
  assert.equal(projection.status, 'awaiting_host_verification');
  assert.ok(projection.roots.every(x => x.readable === false && x.writable === false));
  assert.ok(projection.roots.find(x => x.path === '/etc')?.status === 'restricted');
  assert.ok(projection.roots.find(x => x.path === '/srv/storage')?.status === 'restricted');
});
