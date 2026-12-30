import assert from "node:assert/strict";
import test from "node:test";
import { parseProtectedIdentity, parseIdentitySet, protectedIdentityDigest } from "../lib/genesis/identity.mjs";
import { FOUNDING_IDENTITIES, FOUNDING_IDENTITY_IDS } from "../lib/genesis/founding-identities.mjs";

const fixture = () => JSON.parse(JSON.stringify(FOUNDING_IDENTITIES[0]));

test("three original protected roles reserve stable IDs and report to Overseer", () => {
  assert.deepEqual(FOUNDING_IDENTITY_IDS, [
    "genesis-production", "genesis-visuals", "genesis-surveillance",
  ]);
  assert.deepEqual(FOUNDING_IDENTITIES.map(x => x.roleLabel),
    ["Foundry Director", "Village Architect", "Sentinel"]);
  assert.deepEqual(FOUNDING_IDENTITIES.map(x => x.department),
    ["production", "visuals", "surveillance"]);
  for (const identity of FOUNDING_IDENTITIES) {
    assert.equal(identity.reportsTo, "overseer");
    assert.equal(identity.identityRevision, 1);
    assert.equal(identity.schemaVersion, 1);
    assert.ok(identity.behavioralBoundaries.length >= 5);
  }
});

test("identity does not carry a permanent name, model, memory or authority", () => {
  for (const value of FOUNDING_IDENTITIES) {
    for (const field of ["name", "model", "modelProfile", "permissions", "grants",
      "memory", "lifecycle", "developedPersonality", "relationships"]) {
      assert.equal(Object.hasOwn(value, field), false);
    }
  }
});

test("founding configuration is deeply immutable", () => {
  assert.throws(() => FOUNDING_IDENTITIES.pop(), TypeError);
  assert.throws(() => { FOUNDING_IDENTITIES[0].stableId = "swapped"; }, TypeError);
  assert.throws(() => FOUNDING_IDENTITIES[0].coreTraits.push("unapproved trait"), TypeError);
  assert.throws(() => FOUNDING_IDENTITIES[0].responsibilities.splice(0, 1), TypeError);
  assert.throws(() => FOUNDING_IDENTITY_IDS.push("extra"), TypeError);
});

test("parser clones caller-owned input without mutating it", () => {
  const supplied = fixture();
  const parsed = parseProtectedIdentity(supplied);
  supplied.coreTraits[0] = "changed";
  supplied.roleLabel = "changed";
  assert.notEqual(parsed.coreTraits[0], supplied.coreTraits[0]);
  assert.notEqual(parsed.roleLabel, supplied.roleLabel);
  assert.ok(Object.isFrozen(parsed.behavioralBoundaries));
});

test("identity parser rejects unknown and missing keys including authority shortcuts", () => {
  for (const [field, value] of [["permissions", { deploy: "allow" }],
    ["model", "gemma3:4b"], ["name", "chosen"], ["memory", []]]) {
    assert.throws(() => parseProtectedIdentity({ ...fixture(), [field]: value }), /unknown fields/u);
  }
  const missing = fixture();
  delete missing.reportsTo;
  assert.throws(() => parseProtectedIdentity(missing), /missing or unknown/u);
});

test("identity schema and revision are strictly versioned", () => {
  for (const value of [2, "1", null, undefined]) {
    assert.throws(() => parseProtectedIdentity({ ...fixture(), schemaVersion: value }), /schemaVersion/u);
  }
  for (const value of [0, -1, 1.1, "1", Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => parseProtectedIdentity({ ...fixture(), identityRevision: value }), /identityRevision/u);
  }
});

test("stable IDs and reporting identifiers are bounded and non-self-supervising", () => {
  for (const stableId of ["", "UPPER", "bad/id", "bad--id", "a".repeat(65), "__proto__"]) {
    assert.throws(() => parseProtectedIdentity({ ...fixture(), stableId }), /stableId/u);
  }
  assert.throws(() => parseProtectedIdentity({ ...fixture(), reportsTo: fixture().stableId }), /self-supervision/u);
  assert.throws(() => parseProtectedIdentity({ ...fixture(), department: "bad/dep" }), /department/u);
});

test("text and lists are bounded, nonempty, single-line and duplicate-free", () => {
  for (const traits of [[], [" "], ["duplicate", "duplicate"], [42], ["a\nb"],
    ["x".repeat(201)], Array.from({ length: 13 }, (_, i) => String(i))]) {
    assert.throws(() => parseProtectedIdentity({ ...fixture(), coreTraits: traits }), /coreTraits/u);
  }
  for (const mission of ["", "leading ", "x".repeat(501), "line\nnext"]) {
    assert.throws(() => parseProtectedIdentity({ ...fixture(), mission }), /mission/u);
  }
});

test("accessor fields and sparse, accessor or extra-property arrays are rejected without invocation", () => {
  let invoked = false;
  const value = fixture();
  Object.defineProperty(value, "mission", { enumerable: true, get() { invoked = true; return "unexpected"; } });
  assert.throws(() => parseProtectedIdentity(value), /data property/u);
  const items = ["first"];
  Object.defineProperty(items, "0", { enumerable: true, get() { invoked = true; return "unexpected"; } });
  assert.throws(() => parseProtectedIdentity({ ...fixture(), coreTraits: items }), /data-only/u);
  assert.throws(() => parseProtectedIdentity({ ...fixture(), coreTraits: new Array(1) }), /dense/u);
  assert.throws(() => parseProtectedIdentity({ ...fixture(), coreTraits: Object.assign(["item"], { extra: true }) }), /dense/u);
  assert.equal(invoked, false);
});

test("set parser rejects duplicate reserved IDs but accepts a future distinct subordinate", () => {
  assert.throws(() => parseIdentitySet([fixture(), fixture()]), /duplicate identifier/u);
  const future = { ...fixture(), stableId: "production-assistant", reportsTo: "genesis-production",
    roleLabel: "Engineering assistant" };
  const values = parseIdentitySet([...FOUNDING_IDENTITIES, future]);
  assert.equal(values.length, 4);
  assert.equal(values[3].reportsTo, "genesis-production");
  assert.ok(Object.isFrozen(values));
});

test("set parser rejects sparse or executable list entries and in-set supervision cycles", () => {
  let invoked = false;
  const values = [fixture()];
  Object.defineProperty(values, "0", { enumerable: true, get() { invoked = true; return fixture(); } });
  assert.throws(() => parseIdentitySet(values), /data-only/u);
  assert.throws(() => parseIdentitySet(new Array(1)), /dense/u);
  assert.throws(() => parseIdentitySet(Object.assign([fixture()], { extra: true })), /dense/u);
  assert.equal(invoked, false);
  const first = { ...fixture(), stableId: "first", reportsTo: "second" };
  const second = { ...fixture(), stableId: "second", reportsTo: "first" };
  assert.throws(() => parseIdentitySet([first, second]), /supervision cycle/u);
});

test("integrity digest is deterministic across serialization and changes with identity revision", () => {
  const original = fixture();
  const reversed = Object.fromEntries(Object.entries(original).reverse());
  const digest = protectedIdentityDigest(original);
  assert.match(digest, /^[0-9a-f]{64}$/u);
  assert.equal(protectedIdentityDigest(reversed), digest);
  assert.equal(protectedIdentityDigest(JSON.parse(JSON.stringify(original))), digest);
  assert.notEqual(protectedIdentityDigest({ ...original, identityRevision: 2 }), digest);
  assert.notEqual(protectedIdentityDigest({ ...original, mission: "changed" }), digest);
  assert.throws(() => protectedIdentityDigest({ ...original, model: "fixture" }), /unknown fields/u);
});
