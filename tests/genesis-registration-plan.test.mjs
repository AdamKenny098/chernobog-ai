import assert from "node:assert/strict";
import test from "node:test";
import { createDormantFoundingPlan } from "../lib/genesis/registration-plan.mjs";
import { FOUNDING_IDENTITIES } from "../lib/genesis/founding-identities.mjs";
import { protectedIdentityDigest } from "../lib/genesis/identity.mjs";

function fixture() {
  return {
    registry: { version: 1, valid: true, count: 2, enabledCount: 1, disabledCount: 1,
      runtimeLifecycleBound: false, issues: [], agents: [
        { manifest: { version: 1, id: "artist" }, enabled: true, status: "enabled" },
        { manifest: { version: 1, id: "steward" }, enabled: false, status: "disabled" },
      ] },
    supervisorRegistryId: "overseer",
    localModelIds: ["gemma3:4b"],
    modelProfiles: Object.fromEntries(FOUNDING_IDENTITIES.map(x => [
      x.stableId, { provider: "ollama", model: "gemma3:4b" },
    ])),
  };
}

test("proposal maps only canonical founding specs into dormant V1 candidates without writes or grants", () => {
  const input = fixture();
  const old = JSON.stringify(input);
  const result = createDormantFoundingPlan(input);
  assert.equal(result.status, "proposal-only");
  assert.equal(result.registrationAuthorized, false);
  assert.equal(result.activationAuthorized, false);
  assert.equal(result.candidates.length, 3);
  assert.deepEqual(result.observedRegistry, { count: 2, enabledCount: 1, disabledCount: 1 });
  assert.equal(JSON.stringify(input), old);
  result.candidates.forEach((value, i) => {
    const identity = FOUNDING_IDENTITIES[i];
    assert.equal(value.stableId, identity.stableId);
    assert.equal(value.protectedIdentityDigest, protectedIdentityDigest(identity));
    assert.equal(value.manifest.name, identity.roleLabel);
    assert.deepEqual(value.manifest.reports_to, ["overseer"]);
    assert.deepEqual(value.manifest.tools, []);
    assert.deepEqual(value.manifest.permissions, {});
    assert.deepEqual(value.manifest.memory, { scope: [] });
    assert.deepEqual(value.administrativeState, { enabled: false });
    assert.deepEqual(Object.keys(value.manifest).sort(), ["version", "id", "name", "role",
      "building", "model", "tools", "permissions", "memory", "reports_to"].sort());
  });
});

test("proposal is immutable, model profiles are independent of protected identity", () => {
  const input = fixture();
  const first = createDormantFoundingPlan(input);
  input.localModelIds.push("independent:fixture");
  input.modelProfiles["genesis-production"].model = "independent:fixture";
  const second = createDormantFoundingPlan(input);
  assert.equal(first.candidates[0].manifest.model.model, "gemma3:4b");
  assert.equal(second.candidates[0].manifest.model.model, "independent:fixture");
  assert.equal(second.candidates[1].manifest.model.model, "gemma3:4b");
  assert.equal(first.candidates[0].protectedIdentityDigest, second.candidates[0].protectedIdentityDigest);
  assert.throws(() => { first.candidates[0].administrativeState.enabled = true; }, TypeError);
  assert.throws(() => first.candidates[0].manifest.tools.push("unapproved"), TypeError);
});

test("explicit supervisor mapping is required and cannot point to a reserved agent", () => {
  for (const supervisorRegistryId of [undefined, "", "genesis", "genesis-production", "bad/id"]) {
    assert.throws(() => createDormantFoundingPlan({ ...fixture(), supervisorRegistryId }), /supervisor/u);
  }
  const input = fixture();
  input.supervisorRegistryId = "chernobog";
  assert.deepEqual(createDormantFoundingPlan(input).candidates[1].manifest.reports_to, ["chernobog"]);
});

test("an invalid, inconsistent or duplicate registry cannot be used", () => {
  const bad = [
    { valid: false }, { version: 2 }, { issues: [{ message: "invalid" }] },
    { runtimeLifecycleBound: true }, { count: 5 }, { enabledCount: 0 },
    { agents: [fixture().registry.agents[0], fixture().registry.agents[0]] },
  ];
  for (const changes of bad) assert.throws(() => createDormantFoundingPlan({
    ...fixture(), registry: { ...fixture().registry, ...changes },
  }), /registry/u);
  const inconsistent = fixture();
  inconsistent.registry.agents[0].status = "disabled";
  assert.throws(() => createDormantFoundingPlan(inconsistent), /inconsistent/u);
});

test("existing reserved registry IDs are not overwritten or adopted", () => {
  for (const id of ["genesis", "genesis-production", "genesis-future"]) {
    const input = fixture();
    input.registry.agents[0].manifest.id = id;
    assert.throws(() => createDormantFoundingPlan(input), /reconciliation required/u);
  }
});

test("profiles must be individual, local and present in supplied inventory; no privilege fields", () => {
  for (const profile of [
    { provider: "remote", model: "gemma3:4b" },
    { provider: "ollama", model: "absent:latest" },
    { provider: "ollama", model: "gemma3:4b", permissions: { deploy: "allow" } },
  ]) {
    const input = fixture();
    input.modelProfiles["genesis-production"] = profile;
    assert.throws(() => createDormantFoundingPlan(input), /model/u);
  }
  const missing = fixture();
  delete missing.modelProfiles["genesis-production"];
  assert.throws(() => createDormantFoundingPlan(missing), /profiles/u);
});

test("malformed data or executable fields are rejected without calling accessors", () => {
  let invoked = false;
  const input = fixture();
  Object.defineProperty(input, "supervisorRegistryId", {
    enumerable: true, get() { invoked = true; return "overseer"; },
  });
  assert.throws(() => createDormantFoundingPlan(input), /invalid input/u);
  const member = fixture();
  Object.defineProperty(member.registry.agents[0], "enabled", {
    enumerable: true, get() { invoked = true; return true; },
  });
  assert.throws(() => createDormantFoundingPlan(member), /administrative state/u);
  assert.equal(invoked, false);
});
