import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { isAbsolute } from 'node:path';

const validId = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,80}$/.test(value);
const maxApprovalMs = 10 * 60_000;

/**
 * Durable authority decisions for fixed adapters. The caller must establish the owner
 * or agent principal before calling this store. The store does not run commands.
 */
export function openPersonaAuthority(file, { owner, registeredActions, clock = Date.now }) {
  if (!isAbsolute(file) || !validId(owner)) throw new Error('Invalid authority configuration');
  const registry = new Map(registeredActions.map(({ id, target, level }) => {
    if (!validId(id) || !validId(target) || ![1, 2, 3].includes(level)) throw new Error('Invalid adapter registration');
    return [id + '/' + target, level];
  }));
  const db = new Database(file, { timeout: 3000 });
  db.exec(`
    CREATE TABLE IF NOT EXISTS persona_policy (
      actor TEXT PRIMARY KEY, district TEXT NOT NULL, ceiling INTEGER NOT NULL,
      routine INTEGER NOT NULL, scopes TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS persona_district (id TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS persona_emergency (
      singleton INTEGER PRIMARY KEY CHECK (singleton = 1), mode TEXT NOT NULL
    );
    INSERT OR IGNORE INTO persona_emergency VALUES (1, 'normal');
    CREATE TABLE IF NOT EXISTS persona_approval (
      id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL,
      evidence TEXT NOT NULL, expires INTEGER NOT NULL, consumed INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS persona_attempt (
      id TEXT PRIMARY KEY, actor TEXT NOT NULL, target TEXT NOT NULL, action TEXT NOT NULL,
      outcome TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS persona_one_active_target ON persona_attempt (target) WHERE outcome = 'running';
    CREATE TABLE IF NOT EXISTS persona_audit (
      sequence INTEGER PRIMARY KEY, recorded INTEGER NOT NULL,
      actor TEXT NOT NULL, event TEXT NOT NULL, detail TEXT NOT NULL
    );
  `);
  const query = sql => db.prepare(sql);
  const transaction = work => db.transaction(work).immediate();
  const audit = (actor, event, detail) =>
    query('INSERT INTO persona_audit (recorded, actor, event, detail) VALUES (?, ?, ?, ?)')
      .run(clock(), actor, event, JSON.stringify(detail));
  const requireOwner = actor => { if (actor !== owner) throw new Error('Owner authority required'); };
  const requireActor = actor => { if (!validId(actor) || actor === owner) throw new Error('Invalid agent principal'); };
  const findLevel = (action, target) => registry.get(action + '/' + target);
  function invalidate(actor) {
    if (actor) query('DELETE FROM persona_approval WHERE actor = ? AND consumed = 0').run(actor);
    else query('DELETE FROM persona_approval WHERE consumed = 0').run();
  }

  return {
    setPolicy(principal, actor, policy) {
      requireOwner(principal);
      requireActor(actor);
      const { district, ceiling, scopes = [], allowRoutine = false } = policy;
      if (!validId(district) || ![0, 1, 2, 3].includes(ceiling) || !Array.isArray(scopes) ||
          scopes.some(scope => !registry.has(scope) || registry.get(scope) > ceiling)) throw new Error('Invalid policy');
      transaction(() => {
        query('INSERT OR REPLACE INTO persona_policy VALUES (?, ?, ?, ?, ?)')
          .run(actor, district, ceiling, allowRoutine === true ? 1 : 0, JSON.stringify([...new Set(scopes)]));
        invalidate(actor);
        audit(principal, 'policy_changed', { actor, district, ceiling, scopes, allowRoutine });
      });
    },
    revokeAgent(principal, actor) {
      requireOwner(principal);
      requireActor(actor);
      transaction(() => {
        query('DELETE FROM persona_policy WHERE actor = ?').run(actor);
        invalidate(actor);
        audit(principal, 'agent_revoked', { actor });
      });
    },
    suspendDistrict(principal, district) {
      requireOwner(principal);
      if (!validId(district)) throw new Error('Invalid district');
      transaction(() => {
        query('INSERT OR IGNORE INTO persona_district VALUES (?)').run(district);
        query(`DELETE FROM persona_approval WHERE consumed = 0 AND actor IN
          (SELECT actor FROM persona_policy WHERE district = ?)`).run(district);
        audit(principal, 'district_suspended', { district });
      });
    },
    setEmergencyMode(principal, mode, { verified = false } = {}) {
      requireOwner(principal);
      if (!['suspended', 'read_only', 'normal'].includes(mode)) throw new Error('Invalid emergency mode');
      transaction(() => {
        if (mode === 'normal' && (verified !== true ||
            query("SELECT 1 FROM persona_attempt WHERE outcome = 'running' LIMIT 1").get())) {
          throw new Error('Verified recovery required');
        }
        query('UPDATE persona_emergency SET mode = ? WHERE singleton = 1').run(mode);
        invalidate();
        audit(principal, 'emergency_mode_changed', { mode });
      });
    },
    approve(principal, plan) {
      requireOwner(principal);
      requireActor(plan.actor);
      if (!validId(plan.evidence) || !findLevel(plan.action, plan.target) ||
          !Number.isSafeInteger(plan.expiresAt) || plan.expiresAt <= clock() ||
          plan.expiresAt - clock() > maxApprovalMs) throw new Error('Invalid approval');
      return transaction(() => {
        const { mode } = query('SELECT mode FROM persona_emergency').get();
        if (mode !== 'normal') throw new Error('Execution suspended');
        const id = randomUUID();
        query('INSERT INTO persona_approval (id, actor, action, target, evidence, expires) VALUES (?, ?, ?, ?, ?, ?)')
          .run(id, plan.actor, plan.action, plan.target, plan.evidence, plan.expiresAt);
        audit(principal, 'approved', { id, actor: plan.actor, action: plan.action, target: plan.target, evidence: plan.evidence });
        return id;
      });
    },
    begin(actor, plan) {
      requireActor(actor);
      const { action, target, evidence, approvalId } = plan;
      if (!validId(action) || !validId(target) || !validId(evidence) ||
          (approvalId != null && !validId(approvalId))) {
        audit(actor, 'attempt_denied', { reason: 'invalid_plan' });
        return { allowed: false, reason: 'invalid_plan' };
      }
      return transaction(() => {
        const deny = reason => {
          audit(actor, 'attempt_denied', { action, target, reason });
          return { allowed: false, reason };
        };
        const level = findLevel(action, target);
        if (!level) return deny('unregistered_action');
        const { mode } = query('SELECT mode FROM persona_emergency').get();
        if (mode !== 'normal') return deny('execution_suspended');
        const policy = query('SELECT * FROM persona_policy WHERE actor = ?').get(actor);
        if (!policy || level > policy.ceiling || !JSON.parse(policy.scopes).includes(action + '/' + target)) {
          return deny('scope_denied');
        }
        if (query('SELECT 1 FROM persona_district WHERE id = ?').get(policy.district)) return deny('district_suspended');
        if (query("SELECT 1 FROM persona_attempt WHERE target = ? AND outcome = 'running'").get(target)) {
          return deny('action_conflict');
        }
        if (approvalId || level !== 1 || !policy.routine) {
          const approval = query(`SELECT 1 FROM persona_approval WHERE id = ? AND actor = ?
            AND action = ? AND target = ? AND evidence = ? AND consumed = 0 AND expires > ?`)
            .get(approvalId ?? '', actor, action, target, evidence, clock());
          if (!approval) return deny('approval_required');
          query('UPDATE persona_approval SET consumed = 1 WHERE id = ?').run(approvalId);
        }
        const id = randomUUID();
        query('INSERT INTO persona_attempt VALUES (?, ?, ?, ?, ?)').run(id, actor, target, action, 'running');
        audit(actor, 'attempt_started', { id, target, action, evidence, approvalId: approvalId ?? null });
        return { allowed: true, id };
      });
    },
    recordOutcome(actor, id, outcome) {
      requireActor(actor);
      if (!['verified', 'failed', 'contained'].includes(outcome)) throw new Error('Invalid adapter outcome');
      return transaction(() => {
        const result = query(`UPDATE persona_attempt SET outcome = ? WHERE id = ?
          AND actor = ? AND outcome = 'running'`).run(outcome, id, actor);
        if (result.changes !== 1) return false;
        audit(actor, 'attempt_finished', { id, outcome });
        return true;
      });
    },
    inspect(principal) {
      requireOwner(principal);
      return {
        mode: query('SELECT mode FROM persona_emergency').get().mode,
        recent: query('SELECT * FROM persona_audit ORDER BY sequence DESC LIMIT 100').all(),
      };
    },
    close() { db.close(); },
  };
}
