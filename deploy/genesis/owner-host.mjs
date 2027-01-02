/** Dormant authority host, socket-activated by systemd. No worker or model access. */
import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { once } from "node:events";
import { openGenesisOwnerControlPlane } from "../../lib/genesis/owner-control-plane.mjs";
import { createGenesisOwnerUnixServer } from "../../lib/genesis/owner-unix-transport.mjs";
import { assertLinuxUnixListener } from "../../lib/genesis/linux-unix-listener.mjs";
import { createGenesisModelInventory } from "../../lib/genesis/model-inventory.mjs";
import { authenticateOwnerDevice } from "../../lib/unification/authority.mjs";

const env = process.env;
const stage = /^\/var\/lib\/genesis-stage-[a-f0-9]{8}$/.test(env.STATE_DIRECTORY ?? "");
const verifyRejection = process.argv.length === 3 && process.argv[2] === "--verify-rejection";
if (process.platform !== "linux" || process.getuid() === 0 || process.umask() !== 0o077 ||
    (!stage && env.STATE_DIRECTORY !== "/var/lib/chernobog-genesis") ||
    (process.argv.length !== 2 && !(stage && verifyRejection)) ||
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
try {
  server.listen({ fd: 3 });
  await once(server, "listening");
  console.log("GENESIS_OWNER_DESCRIPTOR_VERIFIED");
  console.log("GENESIS_OWNER_HOST_READY", JSON.stringify({
    uid: process.getuid(), socket: "systemd-unix", dispatch: "disabled", modelRevision: inventoryEnabled ? "inventory-gated" : "disabled"
  }));
  await new Promise(resolve => {
    const stop = () => resolve();
    process.once("SIGTERM", stop);
    process.once("SIGINT", stop);
  });
} finally {
  plane.revokeOutstanding();
  if (server.listening) await new Promise(resolve => server.close(resolve));
  plane.close();
}
