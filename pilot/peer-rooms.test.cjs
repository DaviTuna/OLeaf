'use strict';
const {test,mock}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{once}=require('node:events'),{WebSocket}=require('ws');
const {startDirectRuntime}=require('./direct-runtime.cjs'),authority=require('./room-authority.cjs');
async function client(config,proof,handover=true){
  const socket=new WebSocket(config.signalUrl);socket.on('error',()=>{});await once(socket,'open');let serial=0;
  const request=(op,data={})=>new Promise((resolve,reject)=>{const id=String(++serial),timer=setTimeout(()=>{off();reject(Error('Timeout '+op));},3000);
    const off=()=>{clearTimeout(timer);socket.off('message',receive);};
    const receive=raw=>{const frame=JSON.parse(raw);if(frame.id===id){off();frame.ok?resolve(frame.result):reject(Object.assign(Error(frame.error.message),frame.error));}};
    socket.on('message',receive);socket.send(JSON.stringify({id,op,data}));});
  const welcome=await request('hello',{key:config.accessKey,name:'Pessoa',...(proof?{resumeToken:proof,handover}:{})});return {socket,request,welcome};
}
async function environment(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-peer-')),apps=[];
  t.after(async()=>{for(const app of apps)await app.close();fs.rmSync(dir,{recursive:true,force:true});});
  const start=async id=>{const app=await startDirectRuntime({profilePath:path.join(dir,id),host:'127.0.0.1',advertisedHosts:['127.0.0.1']});apps.push(app);return app;};return {dir,start};
}
const wait=async predicate=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,10));}assert.fail('Estado esperado não chegou.');};
test('create without entry persists owner rights and keeps existing membership intact',async t=>{
  const {start}=await environment(t),app=await start('create-only'),owner=await client(app.config);
  const active=await owner.request('create',{name:'Chamada atual',kind:'screen'});
  const room=await owner.request('create',{name:'Sala sem entrar',description:'Descrição real',kind:'screen',join:false});
  assert.equal(room.members.length,0);
  assert.equal(room.ownerId,owner.welcome.identity.id);
  assert.ok(app.listSavedRooms().some(r=>r.id===room.id));
  const list=await owner.request('list');
  assert.equal(list.find(r=>r.id===active.id).members.length,1);
  assert.equal(list.find(r=>r.id===room.id).members.length,0);
  await owner.request('update',{id:room.id,input:{name:'Editada sem entrar',kind:'screen'}});
  const joined=await owner.request('join',{code:room.code});assert.equal(joined.members.length,1);
});
test('signed room actions reject forgery and changed payloads',()=>{
  const signed=authority.seal({action:'delete',roomId:'test'},authority.createKey());
  assert.equal(authority.valid(signed,signed.publicKey),true);
  assert.equal(authority.valid({...signed,roomId:'other'},signed.publicKey),false);
  assert.equal(authority.valid(authority.seal({action:'delete'},authority.createKey()),signed.publicKey),false);
});
test('guest persists a joined room, restarts alone, and serves it without the creator', {timeout:20000},async t=>{
  const {start}=await environment(t);const a=await start('a'),b=await start('b');const owner=await client(a.config);
  const room=await owner.request('create',{name:'Sala durável',kind:'screen'});
  const text=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
  const guest=await client((await b.connectInvite(text)).config);await guest.request('join',{code:room.code});
  await wait(()=>b.listSavedRooms().length===1);assert.equal(b.listSavedRooms()[0].selfId,guest.welcome.identity.id);
  await a.close();await b.close();const restarted=await start('b');
  assert.equal(restarted.listSavedRooms()[0].name,'Sala durável');assert.deepEqual(restarted.listSavedRooms()[0].members,[]);
  const resumed=await restarted.resumeSavedRoom(room.id),member=await client(resumed.config,resumed.resumeProof);
  assert.equal(member.welcome.identity.id,guest.welcome.identity.id);
  const joined=await member.request('join',{code:room.code});assert.equal(joined.ownerId,room.ownerId);
  await assert.rejects(member.request('remove',{id:room.id}),e=>e.code==='NOT_ALLOWED');
});
test('owner deletion reaches an offline guest after restart and stale invite cannot resurrect it',{timeout:20000},async t=>{
  const {start}=await environment(t);const a=await start('a'),b=await start('b'),owner=await client(a.config);
  const room=await owner.request('create',{name:'Sala excluída',kind:'screen'}),text=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
  const guest=await client((await b.connectInvite(text)).config);await guest.request('join',{code:room.code});await wait(()=>b.listSavedRooms().length===1);
  await b.close();await owner.request('remove',{id:room.id});assert.equal(a.listSavedRooms().length,0);
  await a.close();const ar=await start('a'),br=await start('b');
  await assert.rejects(br.resumeSavedRoom(room.id),/excluída/);assert.equal(br.listSavedRooms().length,0);
  await assert.rejects(br.connectInvite(text),/excluída/);assert.equal(ar.listSavedRooms().length,0);
  await br.close();const br2=await start('b');assert.equal(br2.listSavedRooms().length,0);
});
test('two saved guests resume together without the owner and a returning owner can update and delete',{timeout:20000},async t=>{
  const {start}=await environment(t);const a=await start('a'),b=await start('b'),c=await start('c'),owner=await client(a.config);
  const room=await owner.request('create',{name:'Sala entre amigos',kind:'screen'}),text=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
  const bob=await client((await b.connectInvite(text)).config),carol=await client((await c.connectInvite(text)).config);
  await bob.request('join',{code:room.code});await carol.request('join',{code:room.code});
  await wait(()=>b.listSavedRooms().length===1&&c.listSavedRooms().length===1);
  // Prepare endpoint advertisements as the renderer does. They are replicated to both members.
  const states=new Map(),proofs=new Map();
  bob.socket.on('message',raw=>{const msg=JSON.parse(raw);if(msg.event==='succession'){states.set(room.id,msg.data);proofs.set(room.id,msg.proof);}});
  await bob.request('name',{name:'Bob'});await wait(()=>states.has(room.id));
  const prepared=await b.prepareSuccession({state:states.get(room.id),proof:proofs.get(room.id)});
  await bob.request('successionReady',prepared);
  await new Promise(resolve=>setTimeout(resolve,30));
  await a.close();await b.close();await c.close();
  const br=await start('b'),cr=await start('c');
  const rb=await br.resumeSavedRoom(room.id),cb=await client(rb.config,rb.resumeProof);await cb.request('join',{code:room.code});
  const rc=await cr.resumeSavedRoom(room.id),cc=await client(rc.config,rc.resumeProof);await cc.request('join',{code:room.code});
  const roster=await cb.request('list');assert.equal(roster[0].members.length,2);assert.equal(cb.welcome.identity.id,bob.welcome.identity.id);assert.equal(cc.welcome.identity.id,carol.welcome.identity.id);
  const ar=await start('a'),ra=await ar.resumeSavedRoom(room.id),ca=await client(ra.config,ra.resumeProof);await ca.request('join',{code:room.code});
  const input={name:'Atualizada pelo dono',kind:'screen'};
  await ca.request('update',{id:room.id,input,ownerAuthority:ar.authorizeRoomMutation({roomId:room.id,op:'update',input})});
  await wait(()=>br.listSavedRooms()[0]?.name==='Atualizada pelo dono');
  await ca.request('remove',{id:room.id,ownerAuthority:ar.authorizeRoomMutation({roomId:room.id,op:'remove'})});await wait(()=>br.listSavedRooms().length===0&&cr.listSavedRooms().length===0);
});
test('expired admission does not expire a saved membership or room',{timeout:15000},async t=>{
  const {start}=await environment(t);const a=await start('a'),b=await start('b'),owner=await client(a.config);
  const room=await owner.request('create',{name:'Sala permanente',kind:'screen'}),text=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
  const guest=await client((await b.connectInvite(text)).config);await guest.request('join',{code:room.code});await wait(()=>b.listSavedRooms().length===1);
  await a.close();await b.close();const future=Date.now()+86400001,clock=mock.method(Date,'now',()=>future);t.after(()=>clock.mock.restore());
  const br=await start('b');assert.equal(br.listSavedRooms().length,1);await assert.rejects(br.connectInvite(text),/expirou/);
  const result=await br.resumeSavedRoom(room.id),resumed=await client(result.config,result.resumeProof);await resumed.request('join',{code:room.code});assert.equal(resumed.welcome.identity.id,guest.welcome.identity.id);
});
test('failed deletion write can be retried and cannot erase the durable copy',{timeout:10000},async t=>{
  const {start,dir}=await environment(t),a=await start('a'),owner=await client(a.config),room=await owner.request('create',{name:'Sala com disco',kind:'screen'});await a.close();
  const {createPeerStore}=require('./peer-store.cjs'),store=createPeerStore(path.join(dir,'a'));
  const record=store.signOwner({action:'delete',roomId:room.id,ownerId:room.ownerId,createdAt:room.createdAt,deletedAt:Date.now()});
  const rename=mock.method(fs,'renameSync',()=>{throw Object.assign(Error('Disco indisponível'),{code:'EACCES'});});
  assert.throws(()=>store.remove(record),/Disco/);assert.ok(store.get(room.id));assert.equal(store.deletion(room.id),undefined);rename.mock.restore();
  assert.equal(store.remove(record),true);assert.ok(createPeerStore(path.join(dir,'a')).deletion(room.id));
});
test('active joined membership keeps working after admission expires',{timeout:10000},async t=>{
  const {start}=await environment(t),a=await start('a'),b=await start('b'),owner=await client(a.config);
  const room=await owner.request('create',{name:'Chamada longa',kind:'screen'}),text=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
  const guest=await client((await b.connectInvite(text)).config);await guest.request('join',{code:room.code});
  const future=Date.now()+86400001,clock=mock.method(Date,'now',()=>future);t.after(()=>clock.mock.restore());
  assert.equal(await guest.request('ping'),null);assert.equal((await guest.request('list'))[0].id,room.id);assert.equal(guest.socket.readyState,WebSocket.OPEN);
});
test('available legacy owner data migrates once with proof, and deletion never reimports it',{timeout:15000},async t=>{
  const {start,dir}=await environment(t),old=await start('old'),owner=await client(old.config),room=await owner.request('create',{name:'Sala legada',kind:'screen'});await old.close();
  const target=path.join(dir,'new');fs.mkdirSync(target);const archive=path.join(target,'legacy-salas-0.4.5.json');fs.copyFileSync(path.join(dir,'old','direct-rooms-v1.json'),archive);
  const app=await start('new');assert.equal(app.migrateLegacy(['x'.repeat(43)]),null);
  const result=app.migrateLegacy([owner.welcome.resumeToken]);assert.equal(result.roomCount,1);
  const resumed=await client(app.config,result.resumeToken,false);assert.equal(resumed.welcome.identity.id,room.ownerId);
  assert.deepEqual(resumed.welcome.joinedRoomIds,[]);
  await resumed.request('remove',{id:room.id});await app.close();const again=await start('new');
  assert.equal(again.migrateLegacy([owner.welcome.resumeToken]),null);assert.equal((await client(again.config)).welcome.rooms.length,0);assert.equal(again.listSavedRooms().length,0);assert.ok(fs.existsSync(archive));
});
