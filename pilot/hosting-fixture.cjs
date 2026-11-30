'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{once}=require('node:events'),{WebSocket}=require('ws');
const {startDirectRuntime}=require('./direct-runtime.cjs');
async function client(config,proof){
 const socket=new WebSocket(config.signalUrl);socket.on('error',()=>{});await once(socket,'open');let serial=0;const states=new Map(),proofs=new Map();
 socket.on('message',raw=>{const f=JSON.parse(raw);if(f.event==='succession'){states.set(f.data.roomId,f.data);proofs.set(f.data.roomId,f.proof);}});
 const request=(op,data={})=>new Promise((resolve,reject)=>{
  const id=String(++serial),timer=setTimeout(()=>{off();reject(Error('Timeout '+op));},5000);
  const off=()=>{clearTimeout(timer);socket.off('message',receive);socket.off('close',closed);};
  const closed=()=>{off();reject(Object.assign(Error('Socket closed'),{code:'CLOSED'}));};
  const receive=raw=>{const f=JSON.parse(raw);if(f.id===id){off();f.ok?resolve(f.result):reject(Object.assign(Error(f.error.message),f.error));}};
  socket.on('message',receive);socket.once('close',closed);socket.send(JSON.stringify({id,op,data}));
 });
 const welcome=await request('hello',{key:config.accessKey,name:'Teste',...(proof?{resumeToken:proof,handover:true}:{})});return {socket,request,welcome,states,proofs};
}
async function environment(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-hosting-101-')),apps=[],clients=[];
 const start=async(id,runtime=startDirectRuntime)=>{const app=await runtime({profilePath:path.join(dir,id),host:'127.0.0.1',advertisedHosts:['127.0.0.1']});apps.push(app);return app;};
 const connect=async(config,proof)=>{const c=await client(config,proof);clients.push(c);return c;};
 t.after(async()=>{for(const c of clients)c.socket.terminate();for(const a of apps)await a.close();fs.rmSync(dir,{recursive:true,force:true});});
 return {start,connect,dir};
}
async function fabric(t,apps,onDial){
 const nodes=[];for(const app of apps){const info=await app.internetInfo(),ws=new WebSocket(info.url);ws.on('error',()=>{});await once(ws,'open');ws.send(JSON.stringify({op:'hello',key:info.key}));await once(ws,'message');nodes.push({app,info,ws});t.after(()=>ws.terminate());}
 const streams=new Map();let roomHost=nodes[0];
 for(const node of nodes)node.ws.on('message',raw=>{const f=JSON.parse(raw);if(f.op==='dial'){
  const target=f.peerId.startsWith('oleaf-v1-room-')?roomHost:nodes.find(n=>f.peerId==='oleaf-v1-node-'+n.info.fingerprint);
  if(onDial?.(node,target,f)==='stall')return;
  if(!target||target.ws.readyState!==WebSocket.OPEN){node.ws.send(JSON.stringify({op:'end',id:f.id,reason:'peer-unavailable'}));return;}
  streams.set(f.id,[node,target]);target.ws.send(JSON.stringify({op:'accept',id:f.id,metadata:f.metadata}));return;
 }const target=streams.get(f.id)?.find(n=>n!==node);if(target?.ws.readyState===WebSocket.OPEN)target.ws.send(raw.toString());if(f.op==='end')streams.delete(f.id);});
 return {nodes,select:app=>{roomHost=nodes.find(n=>n.app===app)}};
}
const settle=()=>new Promise(r=>setTimeout(r,35));
async function joinWithInvite(app,connect,text,room){
 const route=await app.connectInvite(text),person=await connect(route.config);
 await person.request('join',{code:room.code});await settle();
 assert.equal(app.listSavedRooms()[0].selfId,person.welcome.identity.id);
 return person;
}
const legacySource=process.env.OLEAF_TEST_100_RUNTIME??path.join(__dirname,'../.risk/offline-installer-1.0.0-motion-r2/corresponding-source/pilot/direct-runtime.cjs');
module.exports={client,environment,fabric,joinWithInvite,settle,legacySource};
