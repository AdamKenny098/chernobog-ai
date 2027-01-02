import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { matchesLinuxUnixListener, assertLinuxUnixListener } from "../lib/genesis/linux-unix-listener.mjs";

test("Linux listener rows require exact descriptor inode, path and listening stream type", () => {
  const row = "0000000000000000: 00000002 00000000 00010000 0001 01 12345 /run/genesis.sock";
  assert.equal(matchesLinuxUnixListener(row, "12345", "/run/genesis.sock"), true);
  assert.equal(matchesLinuxUnixListener(row, "12346", "/run/genesis.sock"), false);
  assert.equal(matchesLinuxUnixListener(row, "12345", "/run/other.sock"), false);
  assert.equal(matchesLinuxUnixListener(row.replace("00010000", "00000000"), "12345", "/run/genesis.sock"), false);
  assert.equal(matchesLinuxUnixListener(row.replace("0001 01", "0002 01"), "12345", "/run/genesis.sock"), false);
  assert.equal(matchesLinuxUnixListener(row + "\n" + row, "12345", "/run/genesis.sock"), false);
});

test("actual Linux listening descriptor verifies against kernel Unix socket table", { skip: process.platform !== "linux" }, async t => {
  const dir = mkdtempSync(join(tmpdir(), "genesis-fd-"));
  const file = join(dir, "test.sock");
  const server = createServer();
  server.listen(file);
  await once(server, "listening");
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  });
  // Node's internal FD is used only to construct this test fixture.
  const fd = server._handle.fd;
  assert.doesNotThrow(() => assertLinuxUnixListener(fd, file));
  assert.throws(() => assertLinuxUnixListener(fd, file + ".wrong"));
});
