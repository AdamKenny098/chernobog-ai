import test from "node:test";
import assert from "node:assert/strict";
import { createGenesisModelInventory } from "../lib/genesis/model-inventory.mjs";
const reply = value => Response.json(value);
test("inventory defaults disabled and only reads exact local tags endpoint", async () => {
  let calls = 0;
  const fetchImpl = async (url, opts) => {
    calls++;
    assert.equal(url, "http://127.0.0.1:11434/api/tags");
    assert.equal(opts.method, "GET");
    assert.equal(opts.redirect, "error");
    return reply({ models: [{ name: "gemma3:4b", model: "gemma3:4b" }] });
  };
  const off = createGenesisModelInventory({ fetchImpl });
  assert.deepEqual(await off.refresh(), []);
  assert.equal(calls, 0);
  const on = createGenesisModelInventory({ enabled: true, fetchImpl });
  assert.deepEqual(await on.refresh(), ["gemma3:4b"]);
  assert.deepEqual(on.getInstalledModels(), ["gemma3:4b"]);
  assert.equal(calls, 1);
});
test("stale, unavailable, malformed and ambiguous inventory fail closed", async () => {
  let time = 0, value = { models: [{ name: "gemma3:4b" }] };
  const inventory = createGenesisModelInventory({ enabled: true, now: () => time, fetchImpl: async () => reply(value) });
  await inventory.refresh();
  time = 5001;
  assert.deepEqual(inventory.getInstalledModels(), []);
  await inventory.refresh();
  assert.deepEqual(inventory.getInstalledModels(), ["gemma3:4b"]);
  for (const invalid of [{ models: [{ name: "gemma3:4b", model: "wrong" }] },
    { models: [{ name: "a" }, { name: "a" }] }, { models: [{ name: "invalid name" }] }, {}]) {
    value = invalid;
    assert.deepEqual(await inventory.refresh(), []);
    assert.deepEqual(inventory.getInstalledModels(), []);
  }
});
