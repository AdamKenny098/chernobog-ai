import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import { relayPairedPhoneRequest } from '../scripts/phone-unification-relay.mjs';

const prefix='/api/unification/v1/genesis';
const auth='Bearer fixture-token-00000000000000000000000000000000';
const json={'Content-Type':'application/json',Authorization:auth};
async function fixture(t) {
  const calls=[];
  const server=createServer(async (req,res)=>{
    if(!await relayPairedPhoneRequest(req,res,{
      gateway:'http://127.0.0.1:3000',authority:'http://127.0.0.1:3196',
      fetchUpstream:async (target,options)=>{
        calls.push({target:target.href,...options});
        return Response.json({ok:false,error:'fixture_gateway_denied'},{status:403});
      }
    })) res.writeHead(404,{'Content-Type':'application/json'}).end('{}');
  }).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const call=(path,method='POST',headers=json,body='{}')=>new Promise((resolve,reject)=>{
    // Frame each request explicitly; GET/DELETE rejection probes carry no
    // body, and a deliberately rejected request cannot reuse a pooled socket.
    const wireBody=['POST','PUT'].includes(method) ? body : '';
    const req=request(origin,{path,method,agent:false,headers:{
      ...headers, 'Content-Length':Buffer.byteLength(wireBody)
    }},res=>{
      res.resume();res.on('end',()=>resolve(res.statusCode));
    });
    req.on('error',error=>reject(new Error(method+' '+path+' transport error: '+error.code,{cause:error})));
    req.end(wireBody);
  });
  return {calls,call};
}
test('exact Genesis owner POST paths relay unchanged to gateway and never authority',async t=>{
  const f=await fixture(t);
  for(const name of ['challenge','confirm']) {
    const path=prefix+'/owner/'+name;
    assert.equal(await f.call(path,'POST',{...json,'X-Owner':'forged'},'{"command":{"kind":"hold"}}'),403);
    const c=f.calls.at(-1);
    assert.equal(c.target,'http://127.0.0.1:3000'+path);
    assert.deepEqual(c.headers,{Accept:'application/json',Authorization:auth,'Content-Type':'application/json'});
    assert.equal(c.body.toString(),'{"command":{"kind":"hold"}}');
    assert.equal(c.redirect,'error');
  }
  assert.equal(f.calls.length,2);
});
test('Genesis rejects wrong paths, traversal, query, method, media type and oversize before upstream',async t=>{
  const f=await fixture(t);
  const challenge=prefix+'/owner/challenge';
  for(const path of [prefix,prefix+'/owner',prefix+'/owner/exec',challenge+'/',challenge+'?x=1',challenge+'?',prefix+'/owner/../diagnostics',prefix+'/../diagnostics',prefix+'/owner/%2e%2e/confirm',prefix+'/owner/%63hallenge',prefix+'/owner//challenge']) {
    assert.ok([400,404].includes(await f.call(path)),path);
  }
  for(const method of ['GET','PUT','DELETE']) assert.equal(await f.call(challenge,method),405);
  assert.equal(await f.call(challenge,'POST',{Authorization:auth}),400);
  assert.equal(await f.call(challenge,'POST',{'Content-Type':'text/plain',Authorization:auth}),400);
  assert.equal(await f.call(challenge,'POST',json,'x'.repeat(4097)),413);
  assert.equal(f.calls.length,0);
});
test('missing bearer stays missing, gateway remains the final authority',async t=>{
  const f=await fixture(t);
  assert.equal(await f.call(prefix+'/owner/challenge','POST',{'Content-Type':'application/json'}),403);
  assert.equal(f.calls[0].headers.Authorization,undefined);
});
