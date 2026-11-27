'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const https=require('node:https');
const tls=require('node:tls');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {WebSocket}=require('ws');

async function attach(t,transport){
  const info=await transport.info();const ws=new WebSocket(info.url);ws.on('error',()=>{});
  await once(ws,'open');ws.send(JSON.stringify({op:'hello',key:info.key}));await once(ws,'message');
  t.after(()=>ws.terminate());return ws;
}
function relay(a,b){
  for(const [from,to] of [[a,b],[b,a]])from.on('message',raw=>{
    const m=JSON.parse(raw);
    if(m.op==='dial')to.send(JSON.stringify({op:'accept',id:m.id,metadata:m.metadata}));
    else if(['ready','data','end'].includes(m.op))to.send(raw.toString());
  });
}
test('opaque TLS roundtrip crosses bounded duplex relay and retains peer certificate', {timeout:8000},async t=>{
  const {createPeerTunnel}=require('./peer-tunnel.cjs');
  const {loadIdentity}=require('./direct-identity.cjs');
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-tunnel-test-'));t.after(()=>fs.rmSync(profile,{recursive:true,force:true}));
  const identity=loadIdentity(profile);
  const server=https.createServer({key:identity.key,cert:identity.cert},(_req,res)=>res.end('private room metadata'));
  server.on('tlsClientError',()=>{});
  const a=createPeerTunnel({accept:()=>false}),b=createPeerTunnel({accept(meta,socket){assert.equal(meta.code,'ABCDEFGH');server.emit('connection',socket);return true;}});
  t.after(async()=>{await a.close();await b.close();server.close();});
  relay(await attach(t,a),await attach(t,b));
  const stream=await a.dial('oleaf-v1-room-ABCDEFGH',{v:1,kind:'room',code:'ABCDEFGH'});
  const secure=tls.connect({socket:stream,rejectUnauthorized:false});secure.on('error',()=>{});await once(secure,'secureConnect');
  assert.equal(secure.getPeerCertificate().fingerprint256.replaceAll(':','').toLowerCase(),identity.fingerprint);
  const response=await new Promise((resolve,reject)=>{let raw='';secure.on('data',chunk=>{raw+=chunk; if(raw.includes('private room metadata'))resolve(raw);});secure.on('error',reject);secure.write('GET / HTTP/1.1\r\nHost: oleaf\r\nConnection: close\r\n\r\n');});
  assert.match(response,/200 OK/);secure.destroy();
});
test('capability and origin rejection cannot attach renderer or receive native dials', {timeout:4000},async t=>{
  const {createPeerTunnel}=require('./peer-tunnel.cjs');const mux=createPeerTunnel({accept:()=>false});t.after(()=>mux.close());
  const info=await mux.info();const invalid=new WebSocket(info.url,{origin:'https://attacker.test'});invalid.on('error',()=>{});await new Promise(resolve=>invalid.once('close',resolve));
  const unauth=new WebSocket(info.url);unauth.on('error',()=>{});await once(unauth,'open');unauth.send(JSON.stringify({op:'hello',key:'wrong'}));await once(unauth,'close');
  await assert.rejects(mux.dial('oleaf-v1-room-ABCDEFGH',{v:1,kind:'room',code:'ABCDEFGH'}),/encontro|disponível/i);
});
test('peer unavailable is distinct from timeout; close cancels pending streams', {timeout:4000},async t=>{
  const {createPeerTunnel}=require('./peer-tunnel.cjs');const mux=createPeerTunnel({accept:()=>false});t.after(()=>mux.close());
  const ws=await attach(t,mux);ws.on('message',raw=>{const m=JSON.parse(raw);if(m.op==='dial')ws.send(JSON.stringify({op:'end',id:m.id,reason:'peer-unavailable'}));});
  await assert.rejects(mux.dial('oleaf-v1-room-ABCDEFGH',{v:1,kind:'room',code:'ABCDEFGH'}),e=>e.code==='PEER_UNAVAILABLE');
  assert.equal(mux.size,0);
  ws.removeAllListeners('message');await assert.rejects(mux.dial('oleaf-v1-room-ABCDEFGH',{v:1,kind:'room',code:'ABCDEFGH'},20),e=>e.code==='PEER_TIMEOUT');
  assert.equal(mux.size,0);
});
