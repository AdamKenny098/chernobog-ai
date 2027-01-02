/** Metadata-only, offline staging projection. No private memory or result bodies. */
import assert from "node:assert/strict";
import { lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { FOUNDING_IDENTITIES } from "../../lib/genesis/founding-identities.mjs";
import { parseProtectedIdentity, protectedIdentityDigest } from "../../lib/genesis/identity.mjs";
const configured=process.env.STATE_DIRECTORY;
assert.ok(process.platform==="linux" && process.getuid()!==0 && process.umask()===0o077);
const permanent=configured==="/var/lib/chernobog-genesis";
if(permanent) assert.equal(process.env.GENESIS_RESIDENT_VERIFY,"1");
else assert.match(configured??"",/^\/var\/lib\/genesis-stage-[a-f0-9]{8}$/);
const directory=realpathSync(configured);
assert.ok(directory===configured || directory===path.join("/var/lib/private",path.basename(configured)));
const dir=lstatSync(directory), file=path.join(directory,"genesis.sqlite"), info=lstatSync(file);
assert.ok(dir.isDirectory() && dir.uid===process.getuid() && (dir.mode&0o777)===0o700);
assert.ok(info.isFile() && info.nlink===1 && info.uid===process.getuid() && (info.mode&0o777)===0o600);
const db=new DatabaseSync(file,{readOnly:true,allowExtension:false});
try {
  assert.equal(db.prepare("PRAGMA quick_check").get().quick_check,"ok");
  const agents=FOUNDING_IDENTITIES.map(original=>{
    const row=db.prepare("SELECT revision,body,digest FROM identities WHERE agent_id=? ORDER BY revision DESC LIMIT 1").get(original.stableId);
    const identity=parseProtectedIdentity(JSON.parse(row.body));
    assert.equal(protectedIdentityDigest(identity),row.digest);
    assert.equal(identity.stableId,original.stableId);
    assert.equal(identity.identityRevision,row.revision);
    assert.equal(identity.department,original.department);
    assert.equal(identity.reportsTo,"overseer");
    const profile=db.prepare("SELECT revision,model FROM profiles WHERE agent_id=? ORDER BY revision DESC LIMIT 1").get(original.stableId);
    assert.match(profile.model,/^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/);
    const confirmedReceipts=db.prepare("SELECT count(*) AS n FROM work_admissions a JOIN work_result_confirmations c ON c.admission_id=a.id WHERE a.agent_id=?").get(original.stableId).n;
    return {id:original.stableId,role:original.roleLabel,department:original.department,identityRevision:row.revision,
      model:profile.model,profileRevision:profile.revision,confirmedReceipts,status:"dormant"};
  });
  console.log(JSON.stringify({version:1,source:permanent?"production":"staging",observedAt:new Date().toISOString(),executionEnabled:false,agents}));
} finally {db.close();}
