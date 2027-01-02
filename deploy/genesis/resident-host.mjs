/** Permanent dormant resident: verify commissioned state, publish metadata, never dispatch. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { lstatSync, realpathSync, openSync, writeFileSync, fsyncSync, fchmodSync, closeSync, renameSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
assert.equal(process.platform,"linux");
assert.ok(process.getuid()!==0 && process.umask()===0o077);
assert.equal(process.env.STATE_DIRECTORY,"/var/lib/chernobog-genesis");
assert.equal(process.env.RUNTIME_DIRECTORY,"/run/chernobog-genesis-status");
assert.equal(process.env.GENESIS_RESIDENT_VERIFY,"1");
assert.equal(process.argv.length,2);
const statusDir=process.env.RUNTIME_DIRECTORY;
const meta=lstatSync(statusDir);
assert.ok(meta.isDirectory() && meta.uid===process.getuid() && realpathSync(statusDir)===statusDir && (meta.mode&0o777)===0o755);
const code=path.dirname(fileURLToPath(import.meta.url));
function child(name,args=[]) {
  const result=spawnSync(process.execPath,[path.join(code,name),...args],{encoding:"utf8",timeout:20000,maxBuffer:16384,env:process.env});
  if(result.status!==0 || result.error) throw new Error("GENESIS_RESIDENT_VERIFICATION_FAILED: "+name);
  return result.stdout.trim();
}
const verified=child("commission-host.mjs",["--verify"]);
assert.match(verified,/GENESIS_COMMISSIONING_REOPEN_PASSED/);
console.log(verified);
function publish() {
  const snapshot=JSON.parse(child("project-commissioning.mjs"));
  assert.equal(snapshot.source,"production");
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
  } finally {closeSync(fd);}
  renameSync(temporary,file);
  const dir=openSync(statusDir,"r");
  try {fsyncSync(dir);} finally {closeSync(dir);}
}
publish();
console.log("GENESIS_RESIDENT_READY (three commissioned founders; dispatch disabled)");
const timer=setInterval(publish,30000);
const stop=()=>clearInterval(timer);
process.once("SIGTERM",stop);
process.once("SIGINT",stop);
