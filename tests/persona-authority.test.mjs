import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openPersonaAuthority } from '../lib/unification/persona-authority.mjs';

const registeredActions = [
  { id: 'verify', target: 'fixture-service', level: 1 },
  { id: 'repair', target: 'fixture-service', level: 2 },
];
const plan = { actor: 'agent', action: 'repair', target: 'fixture-service', evidence: 'incident-41', expiresAt: 12_000 };
const policy = { district: 'forge', ceiling: 2, scopes: ['repair/fixture-service', 'verify/fixture-service'] };

function setup(t, clock = () => 10_000) {
  const temp = mkdtempSync(join(tmpdir(), 'persona-authority-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  return () => openPersonaAuthority(join(temp, 'authority.sqlite'), { owner: 'owner', registeredActions, clock });
}

test('policy denies by default, scopes actions and rejects self-escalation', t => {
  const open = setup(t);
  usingStore(open(), store => {
    assert.equal(store.begin('agent', plan).reason, 'scope_denied');
    assert.throws(() => store.setPolicy('agent', 'agent', policy), /Owner authority/);
    assert.throws(() => store.approve('agent', plan), /Owner authority/);
    store.setPolicy('owner', 'agent', policy);
    assert.equal(store.begin('agent', { ...plan, target: 'tailscaled' }).reason, 'unregistered_action');
    const approvalId = store.approve('owner', plan);
    assert.equal(store.begin('agent', { ...plan, evidence: 'other-incident', approvalId }).reason, 'approval_required');
    const attempt = store.begin('agent', { ...plan, approvalId });
    assert.equal(attempt.allowed, true);
    assert.equal(store.begin('agent', { ...plan, approvalId }).reason, 'action_conflict');
    assert.equal(store.recordOutcome('different-agent', attempt.id, 'verified'), false);
    assert.equal(store.recordOutcome('agent', attempt.id, 'verified'), true);
    assert.equal(store.begin('agent', { ...plan, approvalId }).reason, 'approval_required');
    assert.ok(store.inspect('owner').recent.some(row => row.event === 'attempt_finished'));
  });
});

test('expired approvals and policy changes cannot authorise an action', t => {
  let now = 10_000;
  const open = setup(t, () => now);
  usingStore(open(), store => {
    store.setPolicy('owner', 'agent', policy);
    const stale = store.approve('owner', plan);
    now = plan.expiresAt;
    assert.equal(store.begin('agent', { ...plan, approvalId: stale }).reason, 'approval_required');
    const pending = store.approve('owner', { ...plan, expiresAt: now + 1000 });
    store.revokeAgent('owner', 'agent');
    store.setPolicy('owner', 'agent', policy);
    assert.equal(store.begin('agent', { ...plan, approvalId: pending }).reason, 'approval_required');
  });
});

test('read-only emergency state survives restart and invalidates earlier approvals', t => {
  const open = setup(t);
  let approvalId;
  usingStore(open(), store => {
    store.setPolicy('owner', 'agent', policy);
    approvalId = store.approve('owner', plan);
    store.setEmergencyMode('owner', 'read_only');
  });
  usingStore(open(), store => {
    assert.equal(store.inspect('owner').mode, 'read_only');
    assert.equal(store.begin('agent', { ...plan, approvalId }).reason, 'execution_suspended');
    assert.throws(() => store.setEmergencyMode('owner', 'normal'), /Verified recovery/);
    store.setEmergencyMode('owner', 'normal', { verified: true });
    assert.equal(store.begin('agent', { ...plan, approvalId }).reason, 'approval_required');
    store.suspendDistrict('owner', 'forge');
    assert.equal(store.begin('agent', plan).reason, 'district_suspended');
  });
});

test('routine execution needs explicit policy and target locking persists across connections', t => {
  const open = setup(t);
  const routine = { ...plan, action: 'verify' };
  usingStore(open(), store => {
    store.setPolicy('owner', 'agent', policy);
    assert.equal(store.begin('agent', routine).reason, 'approval_required');
    store.setPolicy('owner', 'agent', { ...policy, allowRoutine: true });
    const running = store.begin('agent', routine);
    assert.equal(running.allowed, true);
    usingStore(open(), second => {
      assert.equal(second.begin('agent', routine).reason, 'action_conflict');
      second.setEmergencyMode('owner', 'suspended');
      assert.throws(() => second.setEmergencyMode('owner', 'normal', { verified: true }), /Verified recovery/);
    });
    assert.equal(store.recordOutcome('agent', running.id, 'contained'), true);
  });
});

function usingStore(store, verify) {
  try { verify(store); } finally { store.close(); }
}
