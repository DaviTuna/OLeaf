import { it, expect } from 'vitest';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { once } from 'node:events';
import { runInNewContext } from 'node:vm';
import { InternetGateway } from './internet-gateway';
import { DirectClient } from './direct-client';
import { PilotClient } from './pilot-client';
import fixture from '../../../../pilot/hosting-fixture.cjs';

const require = createRequire(import.meta.url);
const { environment, joinWithInvite, legacySource } = fixture;
const {registerDirectIPC}=require('../../../desktop/preview-direct-ipc.cjs');
const preload=readFileSync(new URL('../../../desktop/preview-preload.cjs',import.meta.url),'utf8');

function desktopBridge(runtime) {
  const url='http://127.0.0.1:1472/preview.html',webContents={mainFrame:{url}};
  const handlers=new Map(),exposed=new Map();
  const event={sender:webContents,senderFrame:webContents.mainFrame};
  registerDirectIPC({handle:(name,fn)=>handlers.set(name,fn)},()=>({webContents,isDestroyed:()=>false}),()=>url,runtime);
  runInNewContext(preload,{URL,location:{href:url},process:{isMainFrame:true,platform:'win32'},require:()=>({
    contextBridge:{exposeInMainWorld:(name,api)=>exposed.set(name,api)},
    ipcRenderer:{invoke:(name,...args)=>handlers.get(name)(event,...args)},
  })});
  return exposed.get('oleafDirect');
}

// Deterministic public registrations and reliable data channels. Loopback
// WebSockets, TLS, room discovery, IPC-facing runtime methods and storage are real.
function signaling(registrationDelay=0) {
  const registrations = new Map();
  function createPeer(id) {
    const peer = Object.assign(new EventEmitter(), { id, open: false, destroyed: false });
    peer.destroy = () => {
      if (registrations.get(id) === peer) registrations.delete(id);
      peer.open = false; peer.destroyed = true; peer.emit('close');
    };
    const announce=() => {
      if (registrations.has(id)) { peer.emit('error', {type:'unavailable-id'}); peer.destroy(); }
      else { registrations.set(id,peer); peer.open = true; peer.emit('open',id); }
    };
    if(registrationDelay)setTimeout(()=>{if(!peer.destroyed)announce();},registrationDelay);else queueMicrotask(announce);
    peer.connect = (target, options) => {
      const connection = other => Object.assign(new EventEmitter(), options, {peer:other,open:false});
      const out = connection(target), incoming = connection(id);
      for (const [local, remote] of [[out,incoming],[incoming,out]]) {
        local.send = bytes => { queueMicrotask(() => { if (remote.open) remote.emit('data',bytes); }); };
        local.close = () => {
          if (!local.open && !remote.open) return;
          local.open = false; remote.open = false; local.emit('close'); remote.emit('close');
        };
      }
      queueMicrotask(() => {
        const dest = registrations.get(target);
        if (!dest) { peer.emit('error',{type:'peer-unavailable',message:'Could not connect to peer '+target}); return; }
        dest.emit('connection',incoming);
        incoming.open = true; incoming.emit('open'); out.open = true; out.emit('open');
      });
      return out;
    };
    return peer;
  }
  return {createPeer,registrations};
}

it.skipIf(!existsSync(legacySource))('simultaneous legacy resumes share the elected native host after a cached negative eligibility',async ({onTestFinished})=>{
  const {start,connect}=await environment({after:onTestFinished});
  const legacy=require(legacySource).startDirectRuntime;
  const ownerApp=await start('owner',legacy),owner=await connect(ownerApp.config);
  const room=await owner.request('create',{name:'Eleição após saída',kind:'screen'});
  const invitation=await ownerApp.makeInvite(await owner.request('invite',{roomId:room.id}));
  const profiles=[];
  for(const id of ['host','b','c']){
    const app=await start(id,legacy),person=await joinWithInvite(app,connect,invitation,room);
    await person.request('successionReady',await app.prepareSuccession({state:person.states.get(room.id),proof:person.proofs.get(room.id)}));
    profiles.push(app);
  }
  await ownerApp.close();for(const app of profiles)await app.close();
  const host=await start('host'),hostRoute=await host.resumeLocalRoom(room.id);
  const current=await connect(hostRoute.config,hostRoute.resumeProof);await current.request('join',{code:room.code});
  const b=await start('b'),c=await start('c');
  const {createPeer,registrations}=signaling();
  const gateways=[b,c].map(runtime=>new InternetGateway(desktopBridge(runtime),{createPeer,createSocket:url=>new WebSocket(url)}));
  onTestFinished(()=>gateways.forEach(gateway=>gateway.close()));
  for(const gateway of gateways)await gateway.ensureOnline();
  const alias='oleaf-v1-room-'+room.code;
  expect(registrations.has(alias)).toBe(false);
  for(const app of [b,c])expect((await app.internetInfo()).rooms[0]).toMatchObject({eligible:false,serving:false});
  const existing=await gateways[0].resumeSavedRoom(room.id,room.code);
  expect(existing.config.profileScope).toBe(hostRoute.config.profileScope);
  expect(registrations.has(alias)).toBe(false);
  await host.close();
  // Reusing an existing-only route after its destination restarts must also
  // stay read-only with respect to hosting at the WebSocket upgrade boundary.
  const idle=await start('host');
  expect((await idle.internetInfo()).rooms[0].serving).toBe(false);
  await expect(connect(existing.config,existing.resumeProof)).rejects.toThrow();
  expect((await idle.internetInfo()).rooms[0].serving).toBe(false);
  await b.disconnectInvite(existing.config.accessKey);
  const routes=await Promise.all(gateways.map(gateway=>gateway.resumeSavedRoom(room.id,room.code)));
  const coordinators=await Promise.all([b,c].map(async app=>(await app.internetInfo()).rooms[0].serving));
  expect(coordinators.filter(Boolean)).toHaveLength(1);
  expect(registrations.has(alias)).toBe(true);
  expect(routes[0].config.profileScope).toBe(routes[1].config.profileScope);
  const users=await Promise.all(routes.map(route=>connect(route.config,route.resumeProof)));
  for(const user of users)await user.request('join',{code:room.code});
  for(const user of users)expect((await user.request('list'))[0].members).toHaveLength(2);
},30000);

it('a returning creator follows the occupied alias when the active successor is absent from saved contacts',async ({onTestFinished})=>{
  const {start,connect,dir}=await environment({after:onTestFinished});
  const a=await start('a'),owner=await connect(a.config),b=await start('b');
  const room=await owner.request('create',{name:'Coordenador remoto',kind:'screen'});
  const invite=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
  const bob=await joinWithInvite(b,connect,invite,room);await a.close();
  const ownerFile=join(dir,'a','peer-rooms-v2.json');
  expect(JSON.parse(readFileSync(ownerFile,'utf8')).rooms[room.id].contacts).toHaveLength(0);
  const elected=await b.resumeLocalRoom(room.id),joined=await connect(elected.config,elected.resumeProof);
  await joined.request('join',{code:room.code});
  const broker=signaling(250),open=app=>new InternetGateway(desktopBridge(app),{createPeer:broker.createPeer,createSocket:url=>new WebSocket(url)});
  const first=open(b);onTestFinished(()=>first.close());await first.publishRoom(room.id,room.code);
  const back=await start('a'),second=open(back);onTestFinished(()=>second.close());
  const route=await second.resumeSavedRoom(room.id,room.code),original=await connect(route.config,route.resumeProof);
  const members=await original.request('join',{code:room.code});
  expect(new Set(members.members.map(member=>member.id))).toEqual(new Set([owner.welcome.identity.id,bob.welcome.identity.id]));
},15000);

it('returns to a saved owner and guest over pinned loopback with stalled public signaling and four stale contacts',async ({onTestFinished})=>{
  const {start,connect,dir}=await environment({after:onTestFinished});
  const ownerApp=await start('owner'),owner=await connect(ownerApp.config);
  const room=await owner.request('create',{name:'Retorno com contatos offline',kind:'screen'});
  const invite=await ownerApp.makeInvite(await owner.request('invite',{roomId:room.id}));
  const guests=[];
  for(let i=0;i<4;i++){
    const app=await start('guest'+i),member=await joinWithInvite(app,connect,invite,room);
    await member.request('successionReady',await app.prepareSuccession({state:member.states.get(room.id),proof:member.proofs.get(room.id)}));
    guests.push(app);
  }
  await ownerApp.close();for(const guest of guests)await guest.close();
  const sockets=new Set();let staleDials=0,observeDial;
  const silent=createServer(socket=>{
    staleDials++;sockets.add(socket);observeDial?.(socket);
    socket.resume();socket.on('error',()=>{});socket.once('close',()=>sockets.delete(socket));
  });
  silent.listen(0,'127.0.0.1');await once(silent,'listening');
  onTestFinished(()=>{for(const socket of sockets)socket.destroy();return new Promise(resolve=>silent.close(resolve));});
  const {decodeInvite,encodeInvite}=require('../../../../pilot/direct-invite.cjs');
  const file=join(dir,'owner','peer-rooms-v2.json'),saved=JSON.parse(readFileSync(file,'utf8')),entry=saved.rooms[room.id];
  expect(entry.contacts).toHaveLength(4);
  entry.contacts=entry.contacts.map(text=>encodeInvite({...decodeInvite(text),endpoints:[{host:'127.0.0.1',port:silent.address().port}]}));
  writeFileSync(file,JSON.stringify(saved));
  const restored=await start('owner'),elapsed={};
  // A restored primary with other authorized members must win the public
  // claim once. Then its native host remains established during signaling loss.
  const broker=signaling(),initial=new InternetGateway(desktopBridge(restored),{createPeer:broker.createPeer,createSocket:url=>new WebSocket(url)});
  onTestFinished(()=>initial.close());
  const coldStart=performance.now();
  await initial.publishRoom(room.id,room.code);
  const elected=await initial.resumeSavedRoom(room.id,room.code);
  elapsed.coldOwnerAfterElection=Math.round(performance.now()-coldStart);
  expect(broker.registrations.has('oleaf-v1-room-'+room.code)).toBe(true);
  await restored.disconnectInvite(elected.config.accessKey);initial.close();
  for(const [label,app] of [['owner',restored],['guest',await start('guest0')]]){
    const exposed=desktopBridge(app),memory=new Map();let resumes=0,publicDials=0;
    const bridge={...exposed,resumeExistingRoom:id=>{resumes++;return exposed.resumeExistingRoom(id);},
      connectInternet:data=>{publicDials++;return exposed.connectInternet(data);}};
    const storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};
    if(label==='owner')storage.setItem('vila.pilot.session.v1:oleaf.direct.local',JSON.stringify({token:owner.welcome.resumeToken}));
    const direct=new DirectClient(app.config,{bridge,storage,createClient:config=>new PilotClient(config,{storage})});
    // Hold only the public service offline. Native listeners and TLS are real.
    direct.internet=new InternetGateway(bridge,{createPeer:()=>Object.assign(new EventEmitter(),{destroy(){}}),createSocket:url=>new WebSocket(url)});
    onTestFinished(()=>direct.close());
    await direct.connect();
    const begin=performance.now(),initialDials=staleDials;
    await direct.request('lookup',{code:room.code});elapsed[label+'Preview']=Math.round(performance.now()-begin);
    if(label==='owner')expect(staleDials-initialDials).toBeLessThanOrEqual(8);
    expect(direct.getSnapshot().joinedRoomIds).not.toContain(room.id);
    const beforeJoin=staleDials;
    let firstWave=0,firstClosed=false;
    observeDial=socket=>{
      if(!firstClosed)firstWave++;
      socket.once('close',()=>{ firstClosed=true; });
    };
    await direct.request('join',{code:room.code});elapsed[label+'Joined']=Math.round(performance.now()-begin);
    observeDial=undefined;
    expect(staleDials-beforeJoin).toBe(entry.contacts.length);
    expect(firstWave,'independent contacts dialed before the first stalled JOIN probe closes').toBe(entry.contacts.length);
    expect(resumes).toBe(1);expect(publicDials).toBe(0);
    const repeat=performance.now(),previousDials=staleDials;
    await direct.request('lookup',{code:room.code});await direct.request('join',{code:room.code});
    elapsed[label+'ConnectedReturn']=Math.round(performance.now()-repeat);
    expect(resumes).toBe(1);expect(publicDials).toBe(0);expect(staleDials).toBe(previousDials);
  }
  console.info('saved-room timing (ms)',elapsed);
},60000);
