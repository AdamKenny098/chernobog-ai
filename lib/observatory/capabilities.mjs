const capabilities = new Set([
  "devices.read", "storage.read", "backups.read",
  "filesystem.metadata", "filesystem.content", "filesystem.download", "filesystem.manage",
  "database.inspect", "logs.read", "services.read", "services.manage",
  "network.read", "portal.open", "foundry.development", "foundry.staging",
  "foundry.production", "foundry.withdraw",
]);

const mutations = new Set([
  "services.manage", "filesystem.manage", "foundry.development", "foundry.staging",
  "foundry.production", "foundry.withdraw",
]);

// Identity and grants must come from trusted server-side state.
export function permitsObservatoryCapability(identity, capability, grants, lockdown = true) {
  if (!identity?.id || !capabilities.has(capability) || !Array.isArray(grants)) return false;
  if (!["owner", "device", "service", "overseer", "agent"].includes(identity.kind)) return false;
  if (lockdown && (mutations.has(capability) || identity.kind === "agent")) return false;
  // A positive decision here never substitutes for exact-action approval.
  if (mutations.has(capability) && identity.kind !== "owner") return false;
  return grants.some(grant =>
    grant?.identityId === identity.id &&
    grant.identityKind === identity.kind &&
    grant.capability === capability
  );
}
