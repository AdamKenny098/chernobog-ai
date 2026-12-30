/**
 * Pure, dormant Genesis provisioning proposal for the existing Village V1
 * agent registry. No filesystem/network access, no registration, no state
 * writes, no authority or executable model selection.
 *
 * A real activation must be separately authenticated and authorized, verify
 * the existing host/runtime contracts, and keep the Village reservation gate
 * engaged until those controls are in place.
 */
import { FOUNDING_IDENTITIES } from "./founding-identities.mjs";
import { protectedIdentityDigest } from "./identity.mjs";

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/u;
const MODEL = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/u;
const ROLE = Object.freeze({
  "genesis-production": Object.freeze({ role: "foundry-director", building: "workshop" }),
  "genesis-visuals": Object.freeze({ role: "village-architect", building: "studio" }),
  "genesis-surveillance": Object.freeze({ role: "sentinel", building: "office" }),
});

function fail(message) {
  throw new TypeError(`Genesis registration proposal rejected: ${message}`);
}

function record(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail(label);
  return value;
}

function field(value, key, label) {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor || !descriptor.enumerable || !Object.hasOwn(descriptor, "value")) fail(label);
  return descriptor.value;
}

function dense(value, label, maximum) {
  if (!Array.isArray(value) || value.length > maximum ||
      Reflect.ownKeys(value).length !== value.length + 1) fail(label);
  const output = [];
  for (let i = 0; i < value.length; i++) output.push(field(value, String(i), label));
  return output;
}

function exact(value, keys, label) {
  record(value, label);
  const actual = Reflect.ownKeys(value);
  if (actual.length !== keys.length || actual.some(key => !keys.includes(key))) fail(label);
  return Object.fromEntries(keys.map(key => [key, field(value, key, label)]));
}

function inspectRegistry(snapshot) {
  const source = record(snapshot, "missing registry");
  if (field(source, "version", "registry version") !== 1 ||
      field(source, "valid", "registry validity") !== true ||
      field(source, "runtimeLifecycleBound", "registry semantics") !== false ||
      dense(field(source, "issues", "registry issues"), "registry issues", 256).length !== 0) {
    fail("invalid or incompatible registry");
  }
  const members = dense(field(source, "agents", "registry members"), "registry members", 1024);
  const ids = new Set();
  let enabled = 0;
  for (const raw of members) {
    const member = record(raw, "registry member");
    const manifest = record(field(member, "manifest", "manifest"), "manifest");
    const id = field(manifest, "id", "manifest ID");
    const active = field(member, "enabled", "administrative state");
    if (typeof id !== "string" || !ID.test(id) || ids.has(id) || typeof active !== "boolean") {
      fail("invalid or duplicate registry member");
    }
    if (field(manifest, "version", "manifest version") !== 1 ||
        field(member, "status", "registry status") !== (active ? "enabled" : "disabled")) {
      fail("inconsistent registry member");
    }
    if (id === "genesis" || id.startsWith("genesis-")) {
      fail("reserved Genesis registry ID already exists; reconciliation required");
    }
    ids.add(id);
    if (active) enabled++;
  }
  if (field(source, "count", "registry count") !== members.length ||
      field(source, "enabledCount", "registry count") !== enabled ||
      field(source, "disabledCount", "registry count") !== members.length - enabled) {
    fail("registry counts do not reconcile");
  }
  return Object.freeze({ count: members.length, enabledCount: enabled, disabledCount: members.length - enabled });
}

/**
 * The caller must supply a registry snapshot and explicit proposed supervisor
 * mapping and individual local-model profiles. The function checks structure,
 * not proof of authorization or model availability. A model list from an
 * untrusted caller is not sufficient evidence to enable a model in production.
 */
export function createDormantFoundingPlan(input) {
  const { registry, supervisorRegistryId, localModelIds, modelProfiles } = exact(
    input, ["registry", "supervisorRegistryId", "localModelIds", "modelProfiles"], "invalid input",
  );
  const observedRegistry = inspectRegistry(registry);
  if (typeof supervisorRegistryId !== "string" || !ID.test(supervisorRegistryId) ||
      supervisorRegistryId === "genesis" || supervisorRegistryId.startsWith("genesis-")) {
    fail("explicit external supervisor mapping required");
  }
  const installed = dense(localModelIds, "local model inventory", 128);
  if (installed.length < 1 || installed.some(x => typeof x !== "string" || !MODEL.test(x)) ||
      new Set(installed).size !== installed.length) fail("invalid local model inventory");
  const profiles = exact(modelProfiles, FOUNDING_IDENTITIES.map(x => x.stableId), "individual model profiles required");
  const candidates = FOUNDING_IDENTITIES.map(identity => {
    const profile = exact(profiles[identity.stableId], ["provider", "model"], "invalid individual model profile");
    if (profile.provider !== "ollama" || typeof profile.model !== "string" ||
        !MODEL.test(profile.model) || !installed.includes(profile.model)) fail("local proposed model unavailable");

    const visual = ROLE[identity.stableId];
    const manifest = Object.freeze({
      version: 1,
      id: identity.stableId,
      // V1 requires name; this is only the existing human-readable role label.
      name: identity.roleLabel,
      role: visual.role,
      building: Object.freeze({ type: visual.building }),
      model: Object.freeze({ provider: "ollama", model: profile.model }),
      tools: Object.freeze([]),
      permissions: Object.freeze({}),
      memory: Object.freeze({ scope: Object.freeze([]) }),
      reports_to: Object.freeze([supervisorRegistryId]),
    });
    return Object.freeze({
      stableId: identity.stableId,
      identityRevision: identity.identityRevision,
      protectedIdentityDigest: protectedIdentityDigest(identity),
      manifest,
      administrativeState: Object.freeze({ enabled: false }),
    });
  });
  return Object.freeze({
    version: 1,
    status: "proposal-only",
    registrationAuthorized: false,
    activationAuthorized: false,
    observedRegistry,
    candidates: Object.freeze(candidates),
  });
}
