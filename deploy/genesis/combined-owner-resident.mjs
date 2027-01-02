/** Staging-only combined resident and typed owner authority. No dispatch. */
import assert from "node:assert/strict";
import { lstatSync, realpathSync, openSync, writeFileSync, fsyncSync, fchmodSync, closeSync, renameSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { once } from "node:events";
import { openGenesisOwnerControlPlane } from "../../lib/genesis/owner-control-plane.mjs";
import { createGenesisOwnerUnixServer } from "../../lib/genesis/owner-unix-transport.mjs";
import { assertLinuxUnixListener } from "../../lib/genesis/linux-unix-listener.mjs";
import { createGenesisModelInventory } from "../../lib/genesis/model-inventory.mjs";
import { authenticateOwnerDevice } from "../../lib/unification/authority.mjs";

const env = process.env;
const stage = /^\/var\/lib\/genesis-stage-[a-f0-9]{8}$/.test(env.STATE_DIRECTORY ?? "");
const verifyRejection = true;
if (process.platform !== "linux" || process.getuid() === 0 || process.umask() !== 0o077 ||
    !stage || process.argv.length !== 2 ||
    env.CHERNOBOG_GENESIS_OWNER_AUTHORITY_ENABLED !== "1" ||
    env.LISTEN_PID !== String(process.pid) || env.LISTEN_FDS !== "1" ||
    env.LISTEN_FDNAMES !== "genesis-owner") throw new Error("GENESIS_OWNER_INVALID_SERVICE_CONTEXT");
const configured = env.STATE_DIRECTORY;
const directory = realpathSync(configured);
if (directory !== configured && directory !== path.join("/var/lib/private", path.basename(configured))) {
  throw new Error("GENESIS_OWNER_INVALID_STATE_PATH");
}
const info = lstatSync(directory);
if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o777) !== 0o700) {
  throw new Error("GENESIS_OWNER_INVALID_STATE_PERMISSIONS");
}
const socketPath = "/run/" + path.basename(configured) + "-owner.sock";
const socket = lstatSync(socketPath);
if (!socket.isSocket() || socket.uid !== 0 || (socket.mode & 0o777) !== 0o660 ||
    !/^[0-9]+$/.test(env.GENESIS_GATEWAY_GID ?? "") ||
    socket.gid !== Number(env.GENESIS_GATEWAY_GID)) throw new Error("GENESIS_OWNER_INVALID_SOCKET_PERMISSIONS");
// Node does not guarantee a pathname from server.address() when adopting a
// pre-opened Unix FD. Verify the actual inherited Linux listening socket first.
assertLinuxUnixListener(3, socketPath);
if (verifyRejection) {
  // Synthetic credential, sent only to the independently configured local
  // session endpoint. Availability failure is not accepted as rejection.
  const result = await authenticateOwnerDevice(new Request("http://localhost", {
    headers: { Authorization: "Bearer genesis-negative-fixture-" + "0".repeat(32) }
  }), env);
  if (result !== null) throw new Error("GENESIS_LIVE_AUTH_REJECTION_FAILED");
  console.log("GENESIS_LIVE_AUTH_REJECTION_PASSED");
}

// The same lifetime systemd/flock owner holds state for historical verification,
// read-only projection and the narrow owner plane. No second host or writer.
const codeDir = path.dirname(fileURLToPath(import.meta.url));
const statusDir = "/run/" + path.basename(configured) + "-status";
assert.equal(env.RUNTIME_DIRECTORY,statusDir);
const statusMeta=lstatSync(statusDir);
assert.ok(statusMeta.isDirectory() && statusMeta.uid===process.getuid() &&
  (statusMeta.mode&0o777)===0o755 && realpathSync(statusDir)===statusDir);
function child(name) {
  const result=spawnSync(process.execPath,[path.join(codeDir,name)],{
    encoding:"utf8",timeout:20000,maxBuffer:16384,env:{...env,GENESIS_HISTORY_VERIFY:"1"}
  });
  if(result.status!==0 || result.error) throw new Error("GENESIS_COMBINED_VERIFICATION_FAILED: "+name);
  return result.stdout.trim();
}
const verified=child("verify-commission-history.mjs");
assert.match(verified,/GENESIS_HISTORICAL_RECEIPTS_PASSED/);
console.log(verified);
function publish() {
  const snapshot=JSON.parse(child("project-commissioning.mjs"));
  assert.equal(snapshot.source,"staging");
  assert.equal(snapshot.executionEnabled,false);
  assert.equal(snapshot.agents.length,3);
  assert.ok(snapshot.agents.every(a=>a.status==="dormant"));
  const file=path.join(statusDir,"status.json");
  const temporary=path.join(statusDir,".status-"+randomUUID());
  const fd=openSync(temporary,"wx",0o600);
  try {
    writeFileSync(fd,JSON.stringify(snapshot)+"\n");
    fchmodSync(fd,0o644);
    fsyncSync(fd);
  } finally { closeSync(fd); }
  renameSync(temporary,file);
  const dir=openSync(statusDir,"r");
  try {fsyncSync(dir);} finally {closeSync(dir);}
}
publish();

// Model inventory is independently opt-in and read-only; no generation.
const inventoryEnabled = env.CHERNOBOG_GENESIS_MODEL_INVENTORY_ENABLED === "1";
const inventory = createGenesisModelInventory({ enabled: inventoryEnabled });
// No implicit initialization or migration.
const plane = openGenesisOwnerControlPlane({
  file: path.join(directory, "genesis.sqlite"), env,
  create: false, migrate: false, getInstalledModels: inventory.getInstalledModels,
  refreshInstalledModels: inventory.refresh
});
const server = createGenesisOwnerUnixServer({ controlPlane: plane, enabled: true });
let timer;
try {
  server.listen({ fd: 3 });
  await once(server, "listening");
  console.log("GENESIS_OWNER_DESCRIPTOR_VERIFIED");
  console.log("GENESIS_COMBINED_OWNER_RESIDENT_READY", JSON.stringify({
    uid: process.getuid(), socket: "systemd-unix", dispatch: "disabled", modelRevision: inventoryEnabled ? "inventory-gated" : "disabled"
  }));
  timer=setInterval(publish,30000);
  await new Promise(resolve => {
    const stop = () => resolve();
    process.once("SIGTERM", stop);
    process.once("SIGINT", stop);
  });
} finally {
  if(timer) clearInterval(timer);
  plane.revokeOutstanding();
  if (server.listening) await new Promise(resolve => server.close(resolve));
  plane.close();
}
