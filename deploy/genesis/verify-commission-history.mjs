/** Read-only Nitro historical proof. Host/operator must hold the exclusive state lock. */
import assert from "node:assert/strict";
import path from "node:path";
import { lstatSync, realpathSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { verifyCommissioningHistory } from "../../lib/genesis/commissioning-history.mjs";
import { createDurableTaskQueue } from "../../../village/runtime/genesis-staging/task-queue.mjs";

const expectedReceipts = Object.freeze({
  "genesis-production":"945034901591c7b0159c8e88fb8ef06d6194c3875acab288c8f084dccc305b5f",
  "genesis-visuals":"f8d1ed42a0fccb2f9556750d879d3b3bfb34cbc16a467e112b7d2eaaaf2369e4",
  "genesis-surveillance":"14ebd39a8887670f4424c9a24ea0ee83b36c1d46962e2567e7ec26ea1870c801"
});
assert.equal(process.platform,"linux");
assert.ok(process.getuid()!==0 && process.umask()===0o077);
assert.equal(process.argv.length,2);
assert.equal(process.env.GENESIS_HISTORY_VERIFY,"1");
const configured=process.env.STATE_DIRECTORY;
// Staging-only until the joint owner/resident service is reviewed.
assert.match(configured??"",/^\/var\/lib\/genesis-stage-[a-f0-9]{8}$/);
const directory=realpathSync(configured);
assert.ok(directory===configured || directory===path.join("/var/lib/private",path.basename(configured)));
function checked(file, isDirectory) {
  const stat=lstatSync(file);
  assert.ok(realpathSync(file)===file && stat.uid===process.getuid());
  assert.ok(isDirectory ? stat.isDirectory() && (stat.mode&0o777)===0o700 :
    stat.isFile() && stat.nlink===1 && (stat.mode&0o777)===0o600);
}
checked(directory,true);
const runtimeDir=path.join(directory,"commissioning-runtime");
checked(runtimeDir,true);
const file=path.join(directory,"genesis.sqlite");
const queueFile=path.join(runtimeDir,"tasks.json");
checked(file,false); checked(queueFile,false);
const db=new DatabaseSync(file,{readOnly:true,allowExtension:false});
try {
  assert.equal(db.prepare("PRAGMA application_id").get().application_id,0x47454e31);
  assert.equal(db.prepare("PRAGMA user_version").get().user_version,4);
  assert.equal(db.prepare("PRAGMA quick_check").get().quick_check,"ok");
  assert.equal(db.prepare("PRAGMA foreign_key_check").get(),undefined);
  const queue=createDurableTaskQueue({statePath:queueFile});
  const rows=await verifyCommissioningHistory({db,getTask:id=>queue.getTask(id),expectedReceipts});
  for(const row of rows) console.log("GENESIS_HISTORY_VERIFIED",row.agentId,row.resultDigest);
  console.log("GENESIS_HISTORICAL_RECEIPTS_PASSED (read-only; no inference or replay)");
} finally {db.close();}
