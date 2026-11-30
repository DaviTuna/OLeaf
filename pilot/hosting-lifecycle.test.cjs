'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{WebSocket}=require('ws');
const {client,environment,fabric,joinWithInvite,settle,legacySource}=require('./hosting-fixture.cjs');
const authority=require('./room-authority.cjs'),succession=require('./succession.cjs');
const {randomUUID,randomBytes}=require('node:crypto');
test('membership confirmation after preview waits for the current admission decision and preserves request order',async t=>{
 let entered,finish;
 const checking=new Promise(resolve=>{entered=resolve;});
 const gate=new Promise(resolve=>{finish=resolve;});
 const {createPilotServer}=require('./server.cjs');
 const accessKey=randomBytes(32).toString('hex');
 const app=createPilotServer({directMode:true,accessKey,port:0,beforeMembership:async()=>{entered();await gate;}});
 const local=await app.start();t.after(()=>app.close());
 const owner=await client({signalUrl:local.url.replace('http:','ws:')+'/signal',accessKey});
 t.after(()=>owner.socket.terminate());
 const room=await owner.request('create',{name:'Confirmação',kind:'screen',join:false});
 await owner.request('lookup',{code:room.code});
 const joined=owner.request('join',{code:room.code}),listed=owner.request('list');
 try{
  assert.equal(await Promise.race([checking.then(()=>true),joined.then(()=>false)]),true);
  assert.equal(app.activeMembers(room.id),0);
 }finally{finish();}
 const confirmed=await joined,rooms=await listed;
 assert.equal(confirmed.members.length,1);assert.equal(rooms[0].members.length,1);
});
test('a visitor disconnecting during admission receives no durable membership',async t=>{
 const {createPilotServer}=require('./server.cjs'),accessKey=randomBytes(32).toString('hex');
 let entered,finish;
 const checking=new Promise(resolve=>{entered=resolve;}),gate=new Promise(resolve=>{finish=resolve;});
 const records=[];
 const app=createPilotServer({directMode:true,accessKey,port:0,beforeMembership:()=>{entered();return gate;},
  onCheckpoint:state=>records.push(state)});
 const local=await app.start();t.after(()=>app.close());
 const config={signalUrl:local.url.replace('http:','ws:')+'/signal',accessKey};
 const owner=await client(config),visitor=await client(config);t.after(()=>owner.socket.terminate());t.after(()=>visitor.socket.terminate());
 const room=await owner.request('create',{name:'Confirmação interrompida',kind:'screen'});
 const canceled=assert.rejects(visitor.request('join',{code:room.code}),{code:'CLOSED'});
 try{
  await checking;visitor.socket.terminate();await canceled;await settle();
 }finally{finish();}
 await settle();
 assert.equal(app.activeMembers(room.id),1);
 assert.ok(records.length>0);
 assert.ok(records.every(state=>state.members.every(member=>member.identity.id!==visitor.welcome.identity.id)));
 assert.equal(visitor.states.size,0);
});
test('admission chains bind every issuer, room, identity, and proof within the checkpoint limit',()=>{
 const root=authority.createKey(),room={id:randomUUID(),ownerId:randomUUID(),code:'ABCDEFGH'},members=[],keys=[];
 let issuer=root;
 for(let i=0;i<32;i++){
  const proof=randomBytes(32).toString('base64url'),memberKey=authority.memberPublic(proof),memberId=i?randomUUID():room.ownerId;
  const tokenHash=succession.hash(proof),cert=authority.seal({action:'admit',roomId:room.id,memberId,memberKey,tokenHash},issuer);
  members.push({identity:{id:memberId,name:'Membro',initials:'M',color:'gold'},tokenHash,connectionId:randomUUID(),media:{},publicKey:memberKey,admission:cert});
  issuer=authority.memberKey(proof);keys.push(proof);
 }
 const signed=authority.seal({action:'room',room},root),state={v:1,roomId:room.id,term:32,revision:1,coordinatorId:members[31].identity.id,ownerTokenHash:members[0].tokenHash,
   room,authority:signed,members,candidates:[],grant:{roomId:room.id,code:room.code,token:randomBytes(32).toString('base64url'),expiresAt:Date.now()+3600000}};
 state.stateId=succession.stateId(state);
 assert.ok(succession.checkState(state,keys[31],{durable:true}));
 assert.ok(Buffer.byteLength(JSON.stringify(state))<127*1024);
 const chain=authority.admissionPath(state,members[31].publicKey),valid=p=>authority.verifiedPath(p,signed.publicKey,room,state.ownerTokenHash);
 assert.equal(chain.length,32);assert.ok(valid(chain));assert.ok(authority.validAdmissions(state));
 assert.equal(valid([...chain,chain.at(-1)]),false);
 const head=chain.slice(0,-1),{signature,publicKey,...leaf}=chain.at(-1);
 for(const cert of [
  authority.seal(leaf,authority.createKey()),{...chain.at(-1),tokenHash:members[5].tokenHash},
  {...chain.at(-1),memberKey:members[5].publicKey},authority.seal({...leaf,roomId:randomUUID()},authority.memberKey(keys[30])),
  authority.seal({...leaf,memberId:room.ownerId,tokenHash:state.ownerTokenHash},authority.memberKey(keys[30])),
 ])assert.equal(valid([...head,cert]),false);
});
test('a moved public alias directs the newcomer into the existing live room',async t=>{
 const {start,connect}=await environment(t),a=await start('a'),b=await start('b'),c=await start('c'),owner=await connect(a.config);
 const room=await owner.request('create',{name:'Uma sala',kind:'screen'}),invite=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
 const bob=await joinWithInvite(b,connect,invite,room);
 const net=await fabric(t,[a,b,c]);net.select(b);
 const route=await c.connectInternet({code:room.code}),late=await connect(route.config),joined=await late.request('join',{code:room.code});
 assert.deepEqual(new Set(joined.members.map(p=>p.id)),new Set([owner.welcome.identity.id,bob.welcome.identity.id,late.welcome.identity.id]));
 assert.equal((await b.internetInfo()).rooms[0].serving,false);
});
for(const first of ['b','c'])test('asymmetric saved memberships recover both identities with alias on '+first,async t=>{
 const {start,connect}=await environment(t),a=await start('a'),b=await start('b'),owner=await connect(a.config);
 const room=await owner.request('create',{name:'Identidades',kind:'screen'}),invite=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
 const bob=await joinWithInvite(b,connect,invite,room);await bob.request('leave',{roomId:room.id});await b.close();
 const c=await start('c'),carol=await joinWithInvite(c,connect,invite,room);
 await a.close();await c.close();
 const elected=await start(first),other=await start(first==='b'?'c':'b'),d=await start('d');await fabric(t,[elected,other,d]);
 const route=await d.connectInternet({code:room.code}),visitor=await connect(route.config);await visitor.request('join',{code:room.code});
 for(const [app,id] of [[elected,first==='b'?bob.welcome.identity.id:carol.welcome.identity.id],[other,first==='b'?carol.welcome.identity.id:bob.welcome.identity.id]]){
  const r=app===elected?await app.resumeLocalRoom(room.id):await app.connectInternet({code:room.code,roomId:room.id});
  const person=await connect(r.config,r.resumeProof);assert.equal(person.welcome.identity.id,id);
  await person.request('join',{code:room.code});await assert.rejects(person.request('remove',{id:room.id}),e=>e.code==='NOT_ALLOWED');
 }
 assert.equal((await visitor.request('list'))[0].members.length,3);
});
test('a restored creator admits guests only after coordinator arbitration',async t=>{
 const {start,connect}=await environment(t),a=await start('a'),owner=await connect(a.config);
 const room=await owner.request('create',{name:'Coordenador atual',kind:'screen'});
 const text=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
 const b=await start('b');await joinWithInvite(b,connect,text,room);await a.close();
 const elected=await b.resumeLocalRoom(room.id),bob=await connect(elected.config,elected.resumeProof);
 await bob.request('join',{code:room.code});
 const restored=await start('a'),c=await start('c'),net=await fabric(t,[b,restored,c]);net.select(b);
 assert.equal(await restored.resumeExistingRoom(room.id),null);
 await assert.rejects(joinWithInvite(c,connect,text,room));
 assert.deepEqual(c.listSavedRooms(),[]);
 const local=await connect(restored.config);
 await assert.rejects(local.request('join',{code:room.code}),{code:'COORDINATOR_PENDING'});
 assert.equal(await restored.resumeExistingRoom(room.id),null);
 const returning=await restored.connectInternet({roomId:room.id,code:room.code});
 const creator=await connect(returning.config,returning.resumeProof);
 const roster=await creator.request('join',{code:room.code});
 assert.deepEqual(new Set(roster.members.map(p=>p.id)),new Set([owner.welcome.identity.id,bob.welcome.identity.id]));
});
test('first invite on stale alias reconciles reachable owner deletion before admission',async t=>{
 const {start,connect}=await environment(t),a=await start('a'),b=await start('b'),owner=await connect(a.config);
 const room=await owner.request('create',{name:'Excluída',kind:'screen'}),invite=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
 await joinWithInvite(b,connect,invite,room);await b.close();await owner.request('remove',{id:room.id});
 const back=await start('b'),d=await start('d'),net=await fabric(t,[a,back,d]);net.select(back);
 await assert.rejects(d.connectInternet({code:room.code}));assert.deepEqual(back.listSavedRooms(),[]);
});
for(const mode of ['pending invitation','redirect offer'])test('destination reconciles deletion before '+mode,async t=>{
 const {start,connect}=await environment(t),a=await start('a'),b=await start('b'),owner=await connect(a.config);
 const room=await owner.request('create',{name:'Exclusão no destino',kind:'screen'}),text=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
 await joinWithInvite(b,connect,text,room);await b.close();
 await owner.request('remove',{id:room.id});await a.close();
 const dest=await start('b'),r=await dest.resumeLocalRoom(room.id),visitor=await start('visitor');
 let alias;
 if(mode==='redirect offer'){
  alias=await start('alias');await joinWithInvite(alias,connect,r.invitation,room);
 }
 await start('a');
 if(alias){
  let destinationDials=0;
  const net=await fabric(t,[dest,alias,visitor],(origin,target,frame)=>{
   if(origin.app===visitor&&target?.app===dest&&frame.metadata.kind==='identity')destinationDials++;
  });net.select(alias);
  await assert.rejects(visitor.connectInternet({code:room.code}));
  assert.equal(destinationDials,0,'destination must withhold the offer before the visitor opens an identity stream');
 }else await assert.rejects(visitor.connectInvite(r.invitation));
 assert.deepEqual(dest.listSavedRooms(),[]);
});
test('preview confirms membership on the same socket after the deleting owner returns',async t=>{
 const {start,connect}=await environment(t),a=await start('a'),b=await start('b'),owner=await connect(a.config);
 const room=await owner.request('create',{name:'Prévia da sala',kind:'screen'});
 const text=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
 await joinWithInvite(b,connect,text,room);await b.close();await owner.request('remove',{id:room.id});await a.close();
 const dest=await start('b'),r=await dest.resumeLocalRoom(room.id),visitor=await start('visitor');
 const route=await visitor.connectInvite(r.invitation),person=await connect(route.config);
 assert.equal((await person.request('lookup',{code:room.code})).id,room.id);
 assert.equal(person.states.size,0);assert.deepEqual(visitor.listSavedRooms(),[]);
 await start('a');
 assert.equal(person.socket.readyState,WebSocket.OPEN);
 await assert.rejects(person.request('join',{code:room.code}),e=>['CLOSED','UNAUTHORIZED','NOT_FOUND'].includes(e.code));
 assert.equal(person.states.size,0);assert.deepEqual(visitor.listSavedRooms(),[]);assert.deepEqual(dest.listSavedRooms(),[]);
});
test('three-contact preflight reaches the owner by pinned LAN when its public identity stalls',async t=>{
 const {start,connect,dir}=await environment(t),a=await start('a'),b=await start('b'),owner=await connect(a.config);
 const room=await owner.request('create',{name:'Rotas diretas',kind:'screen'}),text=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
 await joinWithInvite(b,connect,text,room);const others=[];
 for(const id of ['x','y']){
  const app=await start(id),guest=await joinWithInvite(app,connect,text,room);
  const ready=await app.prepareSuccession({state:guest.states.get(room.id),proof:guest.proofs.get(room.id)});
  await guest.request('successionReady',ready);await settle();others.push(app);
 }
 await b.close();const saved=JSON.parse(fs.readFileSync(path.join(dir,'b','peer-rooms-v2.json'))).rooms[room.id];
 assert.equal(saved.contacts.length,3);
 for(const app of others)await app.close();await owner.request('remove',{id:room.id});
 const copy=await start('b'),visitor=await start('v');let stalls=0;
 const net=await fabric(t,[a,copy,visitor],(origin,target)=>{
  if(origin.app===copy&&target?.app===a){stalls++;return 'stall';}
 });net.select(copy);
 await assert.rejects(visitor.connectInternet({code:room.code}));
 assert.ok(stalls>0);assert.deepEqual(copy.listSavedRooms(),[]);
});
test('released 1.0.0 profiles recover both redirect certificates when their owner returns',{skip:fs.existsSync(legacySource)?false:'Set OLEAF_TEST_100_RUNTIME to the released 1.0.0 pilot/direct-runtime.cjs'},async t=>{
 const legacy=require(legacySource).startDirectRuntime,{start,connect,dir}=await environment(t);
 const a=await start('a',legacy),b=await start('b',legacy),c=await start('c',legacy),owner=await connect(a.config);
 const room=await owner.request('create',{name:'Sala 1.0.0',kind:'screen'}),text=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
 const carol=await joinWithInvite(c,connect,text,room);
 await carol.request('successionReady',await c.prepareSuccession({state:carol.states.get(room.id),proof:carol.proofs.get(room.id)}));
 await joinWithInvite(b,connect,text,room);
 await a.close();await b.close();await c.close();
 const read=id=>JSON.parse(fs.readFileSync(path.join(dir,id,'peer-rooms-v2.json'))).rooms[room.id];
 for(const id of ['a','b','c'])assert.ok(read(id).state.members.every(m=>m.publicKey&&!m.admission));
 const dest=await start('c'),r=await dest.resumeLocalRoom(room.id),host=await connect(r.config,r.resumeProof);await host.request('join',{code:room.code});
 const alias=await start('b');
 assert.equal((await alias.internetInfo()).rooms[0].eligible,false,'a legacy idle peer defers to the live host');
 await start('a');const visitor=await start('v'),net=await fabric(t,[alias,dest,visitor]);net.select(alias);
 const route=await visitor.connectInternet({code:room.code}),newcomer=await connect(route.config);
 assert.equal((await newcomer.request('join',{code:room.code})).members.length,2);
 for(const id of ['b','c']){
  const entry=read(id),memberKey=authority.memberPublic(entry.proof);
  assert.ok(authority.verifiedPath(authority.admissionPath(entry.state,memberKey),entry.state.authority.publicKey,entry.state.room,entry.state.ownerTokenHash));
 }
});
test('a late member admitted by a successor proves its own identity to an older owner-era replica',async t=>{
 const {start,connect}=await environment(t),a=await start('a'),b=await start('b'),c=await start('c'),owner=await connect(a.config);
 const room=await owner.request('create',{name:'Duas sucessões',kind:'screen'}),invite=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
 await joinWithInvite(b,connect,invite,room);await b.close();
 await joinWithInvite(c,connect,invite,room);await a.close();await c.close();
 const successor=await start('c'),d=await start('d');await fabric(t,[successor,d]);
 const first=await d.connectInternet({code:room.code}),guest=await connect(first.config);
 await guest.request('join',{code:room.code});await settle();
 const known=guest.states.get(room.id);
 assert.equal(authority.admissionPath(known,authority.memberPublic(guest.proofs.get(room.id))).length,2);
 await successor.close();await d.close();const older=await start('b'),later=await start('d');await fabric(t,[older,later]);
 const r=await later.connectInternet({code:room.code}),joined=await connect(r.config,r.resumeProof);
 assert.equal(joined.welcome.identity.id,guest.welcome.identity.id);await joined.request('join',{code:room.code});
 await assert.rejects(joined.request('update',{id:room.id,input:{name:'Alteração',kind:'screen'}}),e=>e.code==='NOT_ALLOWED');
});
test('created metadata is hosted and usable by short code before creator joins',{timeout:15000},async t=>{
 const {start,connect}=await environment(t),a=await start('owner'),b=await start('visitor'),owner=await connect(a.config);
 const room=await owner.request('create',{name:'Sem entrada',kind:'screen',join:false});
 assert.deepEqual(room.members,[]);const info=await a.internetInfo();assert.equal(info.rooms.find(r=>r.roomId===room.id)?.serving,true,'metadata hosting must not require membership');
 await fabric(t,[a,b]);const route=await b.connectInternet({code:room.code,roomId:room.id}),guest=await connect(route.config);const joined=await guest.request('join',{code:room.code});
 assert.equal(joined.id,room.id);assert.equal(joined.members.length,1);assert.equal(joined.members[0].id,guest.welcome.identity.id);
 assert.equal((await owner.request('list'))[0].members.some(p=>p.id===owner.welcome.identity.id),false);
});
test('voluntary creator leave keeps native hosting and other members stable even after preparing a successor',{timeout:15000},async t=>{
 const {start,connect}=await environment(t),a=await start('a'),b=await start('b'),c=await start('c'),owner=await connect(a.config);
 const room=await owner.request('create',{name:'Continua online',kind:'screen'}),text=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
 const bob=await connect((await b.connectInvite(text)).config);await bob.request('join',{code:room.code});await settle();
 const prepared=await b.prepareSuccession({state:bob.states.get(room.id),proof:bob.proofs.get(room.id)});await bob.request('successionReady',prepared);await settle();
 await owner.request('leave',{roomId:room.id});await settle();
 assert.equal((await a.internetInfo()).rooms.find(r=>r.roomId===room.id).serving,true,'leaving a participant must not stop its native host');
 assert.equal(bob.states.get(room.id).delegated,undefined);assert.equal((await bob.request('list'))[0].members.length,1);
 await fabric(t,[a,b,c]);const late=await connect((await c.connectInternet({code:room.code,roomId:room.id})).config);assert.equal((await late.request('join',{code:room.code})).members.length,2);
 await bob.request('leave',{roomId:room.id});await late.request('leave',{roomId:room.id});
 assert.equal((await a.internetInfo()).rooms.find(r=>r.roomId===room.id).serving,true,'empty room remains hosted');
});
test('a saved guest can serve short-code discovery after owner and preferred successor disappear without rejoining',{timeout:20000},async t=>{
 const {start,connect}=await environment(t),a=await start('a'),b=await start('b'),c=await start('c'),owner=await connect(a.config);
 const room=await owner.request('create',{name:'Host independente',kind:'screen'}),text=await a.makeInvite(await owner.request('invite',{roomId:room.id}));
 const bobRoute=await b.connectInvite(text),carolRoute=await c.connectInvite(text),bob=await connect(bobRoute.config),carol=await connect(carolRoute.config);await bob.request('join',{code:room.code});await carol.request('join',{code:room.code});await settle();
 for(const [app,person]of [[b,bob],[c,carol]]){const p=await app.prepareSuccession({state:person.states.get(room.id),proof:person.proofs.get(room.id)});await person.request('successionReady',p);await settle();}
 await carol.request('leave',{roomId:room.id});c.disconnectInvite(carolRoute.config.accessKey);
 await a.close();await b.close();await c.close();const restored=await start('c');
 const info=await restored.internetInfo();assert.equal(info.rooms.find(r=>r.roomId===room.id)?.eligible,true,'saved membership remains an eligible host while not participating');
 const d=await start('d');await fabric(t,[restored,d]);const route=await d.connectInternet({code:room.code,roomId:room.id}),newcomer=await connect(route.config);const joined=await newcomer.request('join',{code:room.code});
 assert.equal(joined.ownerId,room.ownerId);assert.equal(joined.members.length,1,'hosting cannot autojoin the saved guest');
 assert.equal(restored.listSavedRooms()[0].selfId,carol.welcome.identity.id);await assert.rejects(newcomer.request('remove',{id:room.id}),e=>e.code==='NOT_ALLOWED');
});

