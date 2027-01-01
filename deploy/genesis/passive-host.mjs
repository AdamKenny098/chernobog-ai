/** Dormant persistent host. No listeners, model access, grants or dispatch. */
import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openGenesisStore } from "../../lib/genesis/protected-store.mjs";

const args = process.argv.slice(2);
const once = args.includes("--once");
const initialize = args.includes("--initialize-empty");
if (args.length !== Number(once) + Number(initialize) || (initialize && !once)) {
  throw new Error("GENESIS_PASSIVE_INVALID_ARGS");
}
const configured = process.env.STATE_DIRECTORY;
if (process.platform !== "linux" || process.getuid() === 0 ||
    !configured || !/^\/var\/lib\/(?:chernobog-genesis|genesis-stage-[a-f0-9]{8})$/.test(configured)) {
  throw new Error("GENESIS_PASSIVE_INVALID_SERVICE_CONTEXT");
}
const directory = realpathSync(configured);
if (directory !== configured && directory !== path.join("/var/lib/private", path.basename(configured))) {
  throw new Error("GENESIS_PASSIVE_INVALID_STATE_PATH");
}
const info = lstatSync(directory);
if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o777) !== 0o700 ||
    process.umask() !== 0o077) throw new Error("GENESIS_PASSIVE_INVALID_STATE_PERMISSIONS");
const file = path.join(directory, "genesis.sqlite");
if (initialize) {
  try {
    lstatSync(file);
    throw new Error("GENESIS_PASSIVE_ALREADY_INITIALIZED");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
// Default-deny authority. A passive host cannot initialize populated state,
// migrate schemas, grant work, expose an API or connect to a model.
const store = openGenesisStore({ file, create: initialize, migrate: false });
try {
  const view = new DatabaseSync(file, { readOnly: true, allowExtension: false });
  try {
    const tables = view.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
    if (!tables.length || tables.some(({name}) => {
      if (!/^[a-z_]+$/.test(name)) throw new Error("GENESIS_PASSIVE_UNEXPECTED_TABLE");
      return view.prepare('SELECT count(*) AS n FROM "' + name + '"').get().n !== 0;
    })) throw new Error("GENESIS_PASSIVE_NONEMPTY_DATABASE");
  } finally { view.close(); }
  const stat = lstatSync(file);
  console.log("GENESIS_PASSIVE_READY", JSON.stringify({
    initialized: initialize, uid: process.getuid(), inode: stat.ino,
    empty: true, network: "not opened", dispatch: "disabled"
  }));
  if (!once) {
    await new Promise(resolve => {
      const timer = setInterval(() => {}, 60000);
      const stop = () => { clearInterval(timer); resolve(); };
      process.once("SIGTERM", stop);
      process.once("SIGINT", stop);
    });
  }
} finally { store.close(); }
