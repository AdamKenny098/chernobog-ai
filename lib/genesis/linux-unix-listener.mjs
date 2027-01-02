/** Linux-only inherited Unix listener verification, before handing FD to Node. */
import { readFileSync, readlinkSync } from "node:fs";

export function matchesLinuxUnixListener(table, inode, socketPath) {
  if (typeof table !== "string" || !/^[0-9]+$/.test(inode) ||
      typeof socketPath !== "string" || !socketPath.startsWith("/") || /\s/.test(socketPath)) return false;
  const rows = table.split("\n").map(line => line.trim().split(/\s+/));
  const matching = rows.filter(row => row.length === 8 && row[6] === inode);
  if (matching.length !== 1) return false;
  const [, , protocol, flags, type, state, , name] = matching[0];
  return protocol === "00000000" && /^[0-9a-fA-F]{8}$/.test(flags) &&
    (Number.parseInt(flags, 16) & 0x10000) !== 0 &&
    type === "0001" && state === "01" && name === socketPath;
}

export function assertLinuxUnixListener(fd, socketPath) {
  if (process.platform !== "linux" || !Number.isInteger(fd) || fd < 3) {
    throw new Error("GENESIS_OWNER_UNEXPECTED_LISTENER");
  }
  const link = readlinkSync("/proc/self/fd/" + fd);
  const match = /^socket:\[([0-9]+)\]$/.exec(link);
  if (!match || !matchesLinuxUnixListener(readFileSync("/proc/self/net/unix", "utf8"), match[1], socketPath)) {
    throw new Error("GENESIS_OWNER_UNEXPECTED_LISTENER");
  }
}
