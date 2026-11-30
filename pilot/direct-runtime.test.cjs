"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const tls = require("node:tls");
const net = require("node:net");
const { WebSocket } = require("ws");
const { createPilotServer } = require("./server.cjs");

function socketClient(socket) {
  let serial = 0;
  return (op, data = {}) => new Promise((resolve, reject) => {
    const id = String(++serial);
    function receive(raw) {
      const response = JSON.parse(raw);
      if (response.id !== id) return;
      cleanup();
      if (response.ok) resolve(response.result);
      else reject(Object.assign(new Error(response.error.message), response.error));
    }
    function closed() { cleanup(); reject(new Error("socket closed")); }
    function cleanup() { socket.off("message", receive); socket.off("close", closed); }
    socket.on("message", receive);
    socket.once("close", closed);
    socket.send(JSON.stringify({id, op, data}));
  });
}
async function hello(config, resumeToken, handover = false) {
  const socket = new WebSocket(config.signalUrl);
  const states = new Map();
  const roomProofs = new Map();
  socket.on("message", raw => {
    const frame = JSON.parse(raw);
    if (frame.event === "succession") {
      states.set(frame.data.roomId, frame.data);
      roomProofs.set(frame.data.roomId, frame.proof);
    }
  });
  await once(socket, "open");
  const request = socketClient(socket);
  const welcome = await request("hello", {key: config.accessKey, name: "Pessoa", resumeToken, rejoin: true, handover});
  return {socket, request, welcome, states, roomProofs};
}
const input = name => ({name, kind: "screen"});
test("identity survives profile restart and matches the certificate private key", t => {
  const {loadIdentity} = require("./direct-identity.cjs");
  const {X509Certificate, createPrivateKey} = require("node:crypto");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "oleaf-id-test-"));
  t.after(() => fs.rmSync(profile, {recursive:true, force:true}));
  const identity = loadIdentity(profile);
  const cert = new X509Certificate(identity.cert);
  assert.ok(cert.verify(cert.publicKey));
  assert.ok(cert.checkPrivateKey(createPrivateKey(identity.key)));
  assert.equal(identity.fingerprint, cert.fingerprint256.replaceAll(":", "").toLowerCase());
  assert.deepEqual(loadIdentity(profile), identity);
});
async function runtime(t, profilePath) {
  if (!profilePath) {
    profilePath = fs.mkdtempSync(path.join(os.tmpdir(), "oleaf-direct-test-"));
    t.after(() => fs.rmSync(profilePath, {recursive: true, force: true}));
  }
  const { startDirectRuntime } = require("./direct-runtime.cjs");
  const app = await startDirectRuntime({profilePath, host: "127.0.0.1", advertisedHosts: ["127.0.0.1"], port: 0});
  t.after(() => app.close());
  return app;
}
function decode(text) { return JSON.parse(Buffer.from(text.slice(7), "base64url")); }
function encode(value) { return "OLEAF1." + Buffer.from(JSON.stringify(value)).toString("base64url"); }
test('offline room edits persist signed metadata and artwork without joining or electing a coordinator',async t=>{
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-offline-edit-'));
  t.after(()=>fs.rmSync(profile,{recursive:true,force:true}));
  let app=await runtime(t,profile),owner=await hello(app.config);
  const image='data:image/png;base64,iVBORw0KGgo=';
  const created=await owner.request('create',{...input('Sala original'),visual:{banner:image,color:'#333333'}});
  owner.socket.terminate();await app.close();
  app=await runtime(t,profile);
  const before=app.listSavedRooms()[0];
  const updated=app.updateSavedRoom({roomId:created.id,input:{...input('Sala editada'),description:'Salva sem entrar',visual:{image,color:'#77cc88'}}});
  assert.equal(updated.name,'Sala editada');assert.equal(updated.description,'Salva sem entrar');
  assert.equal(updated.visual.image,image);assert.deepEqual(updated.members,[]);assert.equal(updated.offline,true);
  assert.equal(updated.selfId,created.ownerId);assert.equal(updated.code,before.code);
  assert.throws(()=>app.updateSavedRoom({roomId:created.id,input:{...input('x')}}),/nome/);
  assert.equal(app.listSavedRooms()[0].name,'Sala editada');
  assert.throws(()=>app.updateSavedRoom({roomId:created.id,input:{...input('Inválida'),visual:{bannerId:'b'.repeat(64)}}}),/imagem/);
  assert.equal((await app.internetInfo()).rooms[0].serving,true);
  await app.close();app=await runtime(t,profile);
  assert.equal(app.listSavedRooms()[0].name,'Sala editada');assert.equal(app.listSavedRooms()[0].visual.image,image);
  // A different member with the same signed state still cannot edit the room.
  const resumed=await app.resumeLocalRoom(created.id),back=await hello(resumed.config,resumed.resumeProof,true);
  t.after(()=>back.socket.terminate());
  const guest=await runtime(t),guestRoute=await guest.connectInvite(resumed.invitation),visitor=await hello(guestRoute.config);
  t.after(()=>visitor.socket.terminate());await visitor.request('join',{code:created.code});
  await new Promise(resolve=>setImmediate(resolve));
  assert.throws(()=>guest.updateSavedRoom({roomId:created.id,input:input('Intrusão')}),/Somente quem criou/);
  app.updateSavedRoom({roomId:created.id,input:{...input('Título sincronizado'),visual:{banner:image,color:'#77cc88'}}});
  const route=await guest.resumeSavedRoom(created.id);guest.disconnectInvite(route.config.accessKey);
  assert.equal(guest.listSavedRooms()[0].name,'Título sincronizado');
  assert.equal(guest.listSavedRooms()[0].visual.banner,image);
});
async function attachInternet(t,app){
  const info=await app.internetInfo();const ws=new WebSocket(info.url);ws.on('error',()=>{});await once(ws,'open');
  ws.send(JSON.stringify({op:'hello',key:info.key}));await once(ws,'message');t.after(()=>ws.terminate());return {info,ws};
}
function internetRelay(nodes){
  const streams=new Map();
  for(const node of nodes)node.ws.on('message',raw=>{
    const frame=JSON.parse(raw);
    if(frame.op==='dial'){
      const target=nodes.find(n=>frame.peerId==='oleaf-v1-node-'+n.info.fingerprint||n.info.rooms.some(r=>frame.peerId==='oleaf-v1-room-'+r.code));
      if(!target){node.ws.send(JSON.stringify({op:'end',id:frame.id,reason:'peer-unavailable'}));return;}
      streams.set(frame.id,[node,target]);target.ws.send(JSON.stringify({op:'accept',id:frame.id,metadata:frame.metadata}));return;
    }
    const pair=streams.get(frame.id),target=pair?.find(n=>n!==node);
    if(target&&target.ws.readyState===WebSocket.OPEN)target.ws.send(raw.toString());
    if(frame.op==='end')streams.delete(frame.id);
  });
}
test('internet short-code admission authenticates TLS and persists native verified room state', {timeout:15000},async t=>{
  const a=await runtime(t),b=await runtime(t),owner=await hello(a.config);t.after(()=>owner.socket.terminate());
  const {room}=await createInvitedRoom(a,owner,'Internet room');
  const na=await attachInternet(t,a),nb=await attachInternet(t,b),nodes=[na,nb];internetRelay(nodes);
  const route=await b.connectInternet({code:room.code,roomId:room.id});
  assert.equal(route.roomId,room.id);assert.equal(route.code,room.code);assert.notEqual(route.config.accessKey,a.config.accessKey);
  const visitor=await hello(route.config);t.after(()=>visitor.socket.terminate());await visitor.request('join',{code:room.code});
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(b.listSavedRooms()[0].id,room.id);
  const state=visitor.states.get(room.id),proof=visitor.roomProofs.get(room.id);
  assert.ok(state);const prepared=await b.prepareSuccession({state,proof,assets:{},avatars:{}});assert.equal(prepared.peerId,visitor.welcome.identity.id);
  await assert.rejects(b.connectInternet({code:room.code,roomId:'00000000-0000-0000-0000-000000000001'}),/outra sala|inválid/i);
  const returning=await b.connectInternet({code:room.code,roomId:room.id});assert.equal(returning.resumeProof,proof);
  await a.close();na.info.rooms=[];
  const restored=await b.resumeLocalRoom(room.id),heir=await hello(restored.config,restored.resumeProof,true);t.after(()=>heir.socket.terminate());
  const same=await heir.request('join',{code:room.code});assert.equal(same.ownerId,room.ownerId);assert.equal(heir.welcome.identity.id,visitor.welcome.identity.id);
  // The rendezvous winner changes, while the saved room and personal identity do not.
  nb.info=await b.internetInfo();
  const c=await runtime(t),nc=await attachInternet(t,c);
  // Fresh fabric for C and the surviving node avoids touching the destroyed owner.
  nb.ws.removeAllListeners('message');nc.ws.removeAllListeners('message');internetRelay([nb,nc]);
  const newcomerRoute=await c.connectInternet({code:room.code}),newcomer=await hello(newcomerRoute.config);t.after(()=>newcomer.socket.terminate());
  assert.equal((await newcomer.request('join',{code:room.code})).id,room.id);
});
test('unavailable rendezvous remains distinguishable and cannot create a phantom room', {timeout:6000},async t=>{
  const app=await runtime(t);const client=await attachInternet(t,app);internetRelay([client]);
  await assert.rejects(app.connectInternet({code:'ABCDEFGH'}),e=>e.code==='PEER_UNAVAILABLE');
  assert.equal(app.listSavedRooms().length,0);
  await assert.rejects(app.resumeLocalRoom('00000000-0000-0000-0000-000000000001'),/salva|excluída/);
});
test('a coordinator signature is specific to this nonce, TLS peer, room, code and recent exchange',()=>{
  const authority=require('./room-authority.cjs');
  const proof='Q'.repeat(43),members=[{publicKey:authority.memberPublic(proof)}];
  const binding={nonce:'1'.repeat(32),fingerprint:'a'.repeat(64),roomId:'room-one',code:'ABCDEFGH'};
  const sign=fields=>authority.seal({action:'rendezvous',at:Date.now(),...binding,...fields},authority.memberKey(proof));
  const signed=sign({});
  assert.ok(authority.validRendezvous(signed,binding,members));
  for(const changed of [{nonce:'2'.repeat(32)},{fingerprint:'b'.repeat(64)},{roomId:'other'},{code:'BCDEFGH2'}]){
    assert.equal(authority.validRendezvous(signed,{...binding,...changed},members),false);
  }
  for(const offset of [-60000,60000])assert.ok(authority.validRendezvous(sign({at:Date.now()+offset}),binding,members));
  for(const other of [sign({action:'room'}),sign({at:Date.now()-600000}),sign({at:Date.now()+600000}),{...signed,signature:'x'.repeat(86)}]){
    assert.equal(authority.validRendezvous(other,binding,members),false);
  }
});
test('saved membership follows an authenticated alias back to the original host with an older checkpoint', {timeout:15000},async t=>{
  const original=await runtime(t),early=await runtime(t),successor=await runtime(t);
  const owner=await hello(original.config),{room,text}=await createInvitedRoom(original,owner,'Checkpoints');
  const earlyRoute=await early.connectInvite(text),visitor=await hello(earlyRoute.config);
  await visitor.request('join',{code:room.code});
  await checkpoint(visitor,room.id);
  early.disconnectInvite(earlyRoute.config.accessKey);
  const next=await hello((await successor.connectInvite(text)).config);
  await next.request('join',{code:room.code});
  await checkpoint(owner,room.id,s=>s.members.some(m=>m.identity.id===next.welcome.identity.id));
  const state=await checkpoint(next,room.id);
  await successor.prepareSuccession({state,proof:next.roomProofs.get(room.id)});
  const promoted=await successor.resumeLocalRoom(room.id);
  const serving=await hello(promoted.config,promoted.resumeProof,true);
  await serving.request('join',{code:room.code});
  const host=await attachInternet(t,successor),known=await attachInternet(t,original),stale=await attachInternet(t,early);
  known.info.rooms=[];internetRelay([host,known,stale]);
  const identityDials=[];
  stale.ws.on('message',raw=>{const f=JSON.parse(raw);if(f.op==='dial'&&f.metadata.kind==='identity')identityDials.push(f.id);});
  assert.equal((await original.connectInternet({code:room.code,roomId:room.id})).resumeProof,owner.roomProofs.get(room.id));
  const earlyReturn=await early.connectInternet({code:room.code,roomId:room.id});
  assert.equal(earlyReturn.resumeProof,visitor.roomProofs.get(room.id));
  assert.equal(decode(earlyReturn.invitation).fingerprint,known.info.fingerprint);
  assert.ok(identityDials.length>0);
});
test('an explicit legacy invite retains its pinned LAN endpoint after short-code discovery', {timeout:10000},async t=>{
  const host=await runtime(t),guest=await runtime(t),owner=await hello(host.config);
  const {room,text}=await createInvitedRoom(host,owner,'Convite LAN');
  const h=await attachInternet(t,host),g=await attachInternet(t,guest);internetRelay([h,g]);
  const found=await guest.connectInternet({code:room.code});
  g.ws.removeAllListeners('message');internetRelay([g]);
  const explicit=await guest.connectInvite(text);
  const member=await hello(explicit.config);
  assert.equal((await member.request('join',{code:room.code})).id,room.id);
  guest.disconnectInvite(found.config.accessKey);
  assert.equal(await member.request('ping'),null);
});
async function createInvitedRoom(app, client, name) {
  const room = await client.request("create", input(name));
  const grant = await client.request("invite", {roomId: room.id});
  const text = await app.makeInvite(grant);
  return {room, grant, text};
}
test("default listener stays closed until invite and accepts literal IPv4 and IPv6 when available", {timeout:10000}, async t => {
  const probe = net.createServer();
  probe.listen(0, "::1");
  try { await once(probe, "listening"); } catch (error) {
    if (["EADDRNOTAVAIL","EAFNOSUPPORT"].includes(error.code)) return t.skip("IPv6 indisponível.");
    throw error;
  }
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const profilePath = fs.mkdtempSync(path.join(os.tmpdir(), "oleaf-dual-test-"));
  t.after(() => fs.rmSync(profilePath, {recursive:true, force:true}));
  const {startDirectRuntime} = require("./direct-runtime.cjs");
  const a = await startDirectRuntime({profilePath, port, advertisedHosts:["127.0.0.1","::1"]});
  t.after(() => a.close());
  const before = net.connect({host:"::1", port});
  await assert.rejects(once(before, "connect"), {code:"ECONNREFUSED"});
  const b = await runtime(t), owner = await hello(a.config);
  const {text} = await createInvitedRoom(a, owner, "IPv6 direto");
  const decoded = decode(text);
  for (const endpoint of decoded.endpoints) {
    const single = encode({...decoded, endpoints:[endpoint]});
    const client = await hello((await b.connectInvite(single)).config);
    assert.equal((await client.request("join", {code:decoded.code})).id, decoded.roomId);
    client.socket.close();
  }
});
test("direct hello has no ICE services and owner may issue a bounded room grant", async t => {
  const accessKey = "owner-test-key";
  const pilot = createPilotServer({accessKey, directMode: true, port: 0});
  const addr = await pilot.start();
  t.after(() => pilot.close());
  const owner = await hello({signalUrl: addr.url.replace("http:", "ws:") + "/signal", accessKey});
  assert.deepEqual(owner.welcome.iceServers, []);
  const room = await owner.request("create", input("Casa"));
  const grant = await owner.request("invite", {roomId: room.id});
  assert.equal(grant.roomId, room.id);
  assert.equal(grant.code, room.code);
  assert.match(grant.token, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(grant.expiresAt > Date.now() && grant.expiresAt <= Date.now() + 86400000);
});
test("two profiles join directly, isolate grants and run independently after host closes", {timeout: 16000}, async t => {
  const a = await runtime(t), b = await runtime(t), c = await runtime(t);
  assert.equal(a.config.direct, true);
  assert.notEqual(a.config.accessKey, b.config.accessKey);
  const owner = await hello(a.config);
  const one = await createInvitedRoom(a, owner, "Primeira");
  const two = await createInvitedRoom(a, owner, "Segunda");
  assert.ok(!JSON.stringify(decode(one.text)).includes(a.config.accessKey));
  const joined = await b.connectInvite(one.text);
  assert.equal(joined.invitation, one.text);
  assert.equal(joined.roomId, one.room.id);
  const guest = await hello(joined.config);
  assert.deepEqual(guest.welcome.iceServers, []);
  assert.notEqual(guest.welcome.identity.id, owner.welcome.identity.id);
  await guest.request("join", {code: one.room.code});
  assert.deepEqual((await guest.request("list")).map(r => r.id), [one.room.id]);
  for (const [op, data] of [
    ["lookup", {code: two.room.code}], ["join", {code: two.room.code}], ["create", input("Guest creation")],
    ["invite", {roomId: one.room.id}], ["remove", {id: one.room.id}],
    ["update", {id: one.room.id, input: input("Changed")}], ["focus", {roomId: two.room.id}],
    ["signal", {roomId: two.room.id, target: owner.welcome.identity.id}],
  ]) await assert.rejects(guest.request(op, data), e => e.code === "NOT_ALLOWED");
  await assert.rejects(hello(joined.config, owner.welcome.resumeToken), e => e.code === "UNAUTHORIZED");
  const guestTwoConfig = (await b.connectInvite(two.text)).config;
  await assert.rejects(hello(guestTwoConfig, guest.welcome.resumeToken), e => e.code === "UNAUTHORIZED");
  const resumed = await hello(joined.config, guest.welcome.resumeToken);
  assert.equal(resumed.welcome.identity.id, guest.welcome.identity.id);
  assert.deepEqual(resumed.welcome.joinedRoomIds, [one.room.id]);
  const independent = await hello(b.config);
  const three = await createInvitedRoom(b, independent, "Terceira");
  const closed = once(resumed.socket, "close");
  await a.close(); await closed;
  await assert.rejects(b.connectInvite(one.text));
  const peer = await hello((await c.connectInvite(three.text)).config);
  assert.equal((await peer.request("join", {code: three.room.code})).id, three.room.id);
});
test("validates manual endpoints, grant binding, expiry, and pin before sending application bytes", {timeout: 11000}, async t => {
  const a = await runtime(t), b = await runtime(t), owner = await hello(a.config);
  const {grant, text} = await createInvitedRoom(a, owner, "Confira");
  const payload = decode(text);
  const manual = decode(await a.makeInvite({...grant, address: "[2001:db8::7]:7443"}));
  assert.deepEqual(manual.endpoints[0], {host: "2001:db8::7", port: 7443});
  await assert.rejects(a.makeInvite({...grant, address: "localhost:443"}));
  await assert.rejects(a.makeInvite({...grant, token: a.config.accessKey}));
  for (const mutation of [
    {endpoints: [{host: "localhost", port: 443}]}, {expiresAt: Date.now()-100},
    {token: "a".repeat(43)}, {code: "ABCDEFGH"},
  ]) await assert.rejects(b.connectInvite(encode({...payload,...mutation})));
  await assert.rejects(b.connectInvite("OLEAF1." + "A".repeat(10000)));
  const { createIdentity } = require("./direct-identity.cjs");
  const identity = createIdentity();
  let count = 0;
  const trap = tls.createServer({key: identity.key, cert: identity.cert}, socket => {
    socket.on("error", () => {}); socket.on("data", chunk => { count += chunk.length; });
  });
  trap.listen(0, "127.0.0.1"); await once(trap, "listening");
  t.after(() => new Promise(resolve => trap.close(resolve)));
  const transportClosed = once(trap, "connection").then(([socket]) => once(socket, "close"));
  await assert.rejects(b.connectInvite(encode({...payload, endpoints: [{host:"127.0.0.1", port:trap.address().port}]})));
  await transportClosed;
  assert.equal(count, 0);
});

test("expired and deleted room grants are rejected at the host even with a changed invitation expiry", {timeout:10000}, async t => {
  const a = await runtime(t), b = await runtime(t), owner = await hello(a.config);
  const {grant, room, text} = await createInvitedRoom(a, owner, "Prazo");
  const first = await b.connectInvite(text);
  const guest = await hello(first.config);
  const now = t.mock.method(Date, "now", () => grant.expiresAt + 1);
  await assert.rejects(guest.request("ping"), error => error.code === "UNAUTHORIZED");
  await assert.rejects(b.connectInvite(encode({...decode(text), expiresAt: grant.expiresAt + 50000})), /recusou/);
  const renewed = await owner.request("invite", {roomId:room.id});
  const replacement = await b.connectInvite(await a.makeInvite(renewed));
  assert.notEqual(replacement.config.profileScope, first.config.profileScope);
  const fresh = await hello(replacement.config);
  assert.notEqual(fresh.welcome.identity.id, guest.welcome.identity.id);
  await assert.rejects(hello(replacement.config, guest.welcome.resumeToken), e => e.code === "UNAUTHORIZED");
  now.mock.restore();
  await owner.request("remove", {id:room.id});
  await assert.rejects(b.connectInvite(text), /recusou/);
});

async function silentEndpoint(t) {
  const server = net.createServer(socket => { socket.on("error", () => {}); socket.resume(); });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  return {server, endpoint:{host:"127.0.0.1", port:server.address().port}};
}
test("disconnect releases active bridges without disturbing another room or exhausting route slots", {timeout:15000}, async t => {
  const a = await runtime(t), b = await runtime(t), owner = await hello(a.config);
  const first = await createInvitedRoom(a, owner, "Rota liberada");
  const second = await createInvitedRoom(a, owner, "Rota mantida");
  const one = (await b.connectInvite(first.text)).config, two = (await b.connectInvite(second.text)).config;
  const primary = await hello(one), other = await hello(two), another = await hello(one);
  const closed = Promise.all([once(primary.socket, "close"), once(another.socket, "close")]);
  b.disconnectInvite(one.accessKey);
  b.disconnectInvite(one.accessKey);
  await closed;
  await assert.rejects(hello(one), /closed/);
  assert.equal(await other.request("ping"), null);
  const keys = new Set([one.accessKey]);
  for (let i=0; i<65; i++) {
    const {config} = await b.connectInvite(first.text);
    assert.ok(!keys.has(config.accessKey));
    keys.add(config.accessKey);
    b.disconnectInvite(config.accessKey);
  }
});
test("disconnect cancels the dial during the guest hello", {timeout:10000}, async t => {
  const a = await runtime(t), b = await runtime(t), owner = await hello(a.config);
  const {text} = await createInvitedRoom(a, owner, "Rota interrompida");
  const original = decode(text), stalled = await silentEndpoint(t);
  const {config} = await b.connectInvite(encode({...original,endpoints:[stalled.endpoint,...original.endpoints]}));
  const accepted = once(stalled.server, "connection");
  const login = assert.rejects(hello(config), /closed/);
  const [wire] = await accepted;
  const closed = once(wire, "close", {signal:AbortSignal.timeout(700)});
  b.disconnectInvite(config.accessKey);
  await Promise.all([login, closed]);
});
test("eight candidate addresses each receive time to connect within the shared deadline", {timeout:12000}, async t => {
  const a = await runtime(t), b = await runtime(t), owner = await hello(a.config);
  const {text,room} = await createInvitedRoom(a, owner, "Oitavo endereço");
  const original = decode(text), endpoints = [];
  for (let i=0; i<7; i++) endpoints.push((await silentEndpoint(t)).endpoint);
  endpoints.push(original.endpoints[0]);
  assert.equal((await b.connectInvite(encode({...original,endpoints}))).roomId, room.id);
});
test("releasing a route during a repeated connect never reinstalls its bridge key", {timeout:8000}, async t => {
  const a = await runtime(t), b = await runtime(t), owner = await hello(a.config);
  const {text} = await createInvitedRoom(a, owner, "Reentrada");
  const {config} = await b.connectInvite(text);
  const original = decode(text), stalled = await silentEndpoint(t);
  const accepted = once(stalled.server, "connection");
  const attempted = assert.rejects(b.connectInvite(encode({...original,endpoints:[stalled.endpoint,...original.endpoints]})));
  const [wire] = await accepted;
  const closed = once(wire, "close", {signal:AbortSignal.timeout(700)});
  b.disconnectInvite(config.accessKey);
  await Promise.all([attempted, closed]);
  await assert.rejects(hello(config), /closed/);
  assert.notEqual((await b.connectInvite(text)).config.accessKey, config.accessKey);
});
test("host profile restart keeps local authority, stored rooms, namespace and unexpired invitations", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oleaf-persist-test-"));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const a = await runtime(t, dir), owner = await hello(a.config);
  const {room, grant} = await createInvitedRoom(a, owner, "Persistente");
  await a.close();
  const again = await runtime(t, dir);
  assert.equal(again.config.accessKey, a.config.accessKey);
  assert.equal(again.config.profileScope, a.config.profileScope);
  const resumed = await hello(again.config, owner.welcome.resumeToken);
  assert.equal(resumed.welcome.identity.id, owner.welcome.identity.id);
  assert.equal(resumed.welcome.rooms[0].id, room.id);
  assert.ok(await again.makeInvite(grant));
  const renewed = await resumed.request("invite", {roomId:room.id});
  assert.equal(renewed.token, grant.token);
});

async function checkpoint(client, roomId, predicate = () => true) {
  for (let i = 0; i < 100; i++) {
    const state = client.states.get(roomId);
    if (state && predicate(state)) return state;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail("O checkpoint esperado não chegou ao membro da sala.");
}

test("checkpoint authorizes only joined peers and transfers stable sessions, media and owner rights", {timeout:20000}, async t => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(),"oleaf-return-test-"));
  t.after(() => fs.rmSync(profile,{recursive:true,force:true}));
  let a = await runtime(t,profile);const b = await runtime(t), c = await runtime(t);
  const owner = await hello(a.config), localB = await hello(b.config);
  const {grant, room, text} = await createInvitedRoom(a, owner, "Sala migrada");
  const second = await createInvitedRoom(a, owner, "Sala separada");
  const privateB = await createInvitedRoom(b, localB, "Sala local");
  const bobConfig = (await b.connectInvite(text)).config;
  const bob = await hello(bobConfig);
  const outsider = await hello((await c.connectInvite(text)).config);
  await outsider.request("lookup", {code:room.code});
  await bob.request("join", {code:room.code});
  await bob.request("sharing", {roomId:room.id, sharing:true, streamId:"bob-screen"});
  const carol = await hello((await c.connectInvite(text)).config);
  await carol.request("join", {code:room.code});
  const state = await checkpoint(bob, room.id, s => s.members.length === 3 && s.members.some(m => m.media.streamId === "bob-screen"));
  assert.equal(state.coordinatorId, owner.welcome.identity.id);
  assert.equal(state.room.ownerId, state.coordinatorId);
  assert.equal(state.room.members, undefined);
  assert.deepEqual(state.grant, grant);
  for (const {welcome} of [owner, bob, carol]) assert.ok(!JSON.stringify(state).includes(welcome.resumeToken));
  assert.equal(outsider.states.size, 0);
  assert.equal(bob.states.has(second.room.id), false);
  await assert.rejects(b.prepareSuccession({state,proof:bob.welcome.resumeToken}));
  const proof = bob.roomProofs.get(room.id), carolProof = carol.roomProofs.get(room.id), ownerProof = owner.roomProofs.get(room.id);
  assert.match(proof,/^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(proof,bob.welcome.resumeToken);
  assert.notEqual(ownerProof,owner.welcome.resumeToken);
  for (const priv of [proof,carolProof,ownerProof]) assert.ok(!JSON.stringify(state).includes(priv));
  const params = {roomId:room.id, stateId:state.stateId, proof};
  await assert.rejects(b.prepareSuccession({state, proof:outsider.welcome.resumeToken}));
  const next = await b.prepareSuccession({state, proof});
  await assert.rejects(b.activateSuccession(params));
  const reordered = {...state,members:state.members.map(({tokenHash,media,connectionId,identity,publicKey,admission}) => ({admission,tokenHash,media,connectionId,identity,publicKey}))};
  assert.deepEqual(await b.prepareSuccession({state:reordered,proof}),next);
  assert.equal(next.peerId, bob.welcome.identity.id);
  assert.deepEqual((await localB.request("list")).map(r => r.id), [privateB.room.id]);
  await assert.rejects(outsider.request("successionReady", next), e => e.code === "NOT_ALLOWED");
  await assert.rejects(bob.request("successionReady", {...next,invitation:second.text}));
  await bob.request("successionReady", next);
  const ready = await checkpoint(carol, room.id, s => s.candidates.some(peer => peer.peerId === next.peerId));
  assert.equal(ready.stateId, state.stateId);
  await assert.rejects(c.connectInvite(next.invitation));
  await assert.rejects(b.activateSuccession({...params, proof:carolProof}));
  await owner.request("leave", {roomId:room.id});
  await checkpoint(carol, room.id, s => s.successorId === next.peerId);
  assert.equal((await checkpoint(carol,room.id)).delegated,undefined);
  // Transfer follows actual native-host loss, not a voluntary participant leave.
  await a.close();a=await runtime(t,profile);await hello(a.config,owner.welcome.resumeToken);
  b.disconnectInvite(bobConfig.accessKey);
  const elected = await b.activateSuccession(params);
  assert.deepEqual(await b.activateSuccession(params), elected);
  const bogusAddress = encode({...decode(next.invitation), endpoints:[{host:"192.0.2.1",port:1}]});
  const scoped = (await b.connectInvite(bogusAddress)).config;
  await assert.rejects(hello(scoped, outsider.welcome.resumeToken, true), e => e.code === "UNAUTHORIZED");
  const resumed = await hello(scoped, proof, true);
  const peers = resumed.welcome.rooms[0].members;
  assert.deepEqual(peers.map(m => m.id).sort(), [bob.welcome.identity.id,carol.welcome.identity.id].sort());
  for (const peer of peers) assert.equal(peer.connectionId, state.members.find(m => m.identity.id === peer.id).connectionId);
  assert.equal(peers.find(p => p.id === next.peerId).streamId, "bob-screen");
  await assert.rejects(resumed.request("update", {id:room.id,input:input("Sem permissão")}), e => e.code === "NOT_ALLOWED");
  await assert.rejects(resumed.request("create", input("Sem permissão")), e => e.code === "NOT_ALLOWED");
  await assert.rejects(resumed.request("lookup", {code:privateB.room.code}), e => e.code === "NOT_ALLOWED");
  const remote = (await c.connectInvite(next.invitation)).config;
  const ch = await hello(remote, carolProof, true);
  assert.equal(ch.welcome.identity.id, carol.welcome.identity.id);
  const nextState = await checkpoint(ch, room.id, s => s.term === state.term + 1);
  assert.equal(nextState.coordinatorId, next.peerId);
  assert.equal(nextState.ownerTokenHash, state.ownerTokenHash);
  await assert.rejects(hello(remote, owner.welcome.resumeToken, true),e => e.code === "UNAUTHORIZED");
  const ownerRoute = (await a.connectInvite(next.invitation)).config;
  const oldOwner = await hello(ownerRoute, ownerProof, true);
  await oldOwner.request("join", {code:room.code});
  const updated=input('Novo título');
  assert.equal((await oldOwner.request("update", {id:room.id,input:updated,ownerAuthority:a.authorizeRoomMutation({roomId:room.id,op:'update',input:updated})})).name, "Novo título");
  await assert.rejects(oldOwner.request("create", input("Outro piloto")), e => e.code === "NOT_ALLOWED");
  const returnState = await checkpoint(oldOwner,room.id,s => s.room.name === "Novo título");
  const ownerStandby = await a.prepareSuccession({state:returnState,proof:ownerProof});
  await a.releaseSuccession({roomId:room.id,proof:ownerProof});
  await assert.rejects(a.activateSuccession({...ownerStandby,proof:ownerProof}));
  const ordinary = await hello(remote, ch.welcome.resumeToken);
  assert.notEqual(ordinary.welcome.rooms[0].members.find(m => m.id === ch.welcome.identity.id).connectionId,
    state.members.find(m => m.identity.id === ch.welcome.identity.id).connectionId);
  const newer = await checkpoint(ordinary, room.id, s => s.room.name === "Novo título");
  assert.equal(ordinary.roomProofs.get(room.id),carolProof);
  const newest = await c.prepareSuccession({state:newer, proof:carolProof});
  await ordinary.request("successionReady", newest);
  await checkpoint(ordinary,room.id,s => s.successorId === newest.peerId);
  const foreign = {...newer,roomId:privateB.room.id};
  await assert.rejects(b.prepareSuccession({state:foreign,proof}));
  await assert.rejects(c.prepareSuccession({state:nextState,proof:carolProof}));
  await b.close();
  await c.activateSuccession({roomId:room.id,stateId:newest.stateId,proof:carolProof});
  const last = await hello((await c.connectInvite(newest.invitation)).config, carolProof, true);
  assert.equal((await checkpoint(last, room.id)).term, state.term + 2);
  await a.close();
  const restarted = await runtime(t,profile);
  await hello(restarted.config,owner.welcome.resumeToken);
  const returned = await hello((await restarted.connectInvite(newest.invitation)).config,ownerProof,true);
  await returned.request("join",{code:room.code});
  const latest = await checkpoint(returned,room.id,s => s.members.some(m => m.identity.id === owner.welcome.identity.id));
  const restored = await restarted.prepareSuccession({state:latest,proof:ownerProof});
  assert.equal(restored.peerId,owner.welcome.identity.id);
});

test("losing the coordinator UI socket preserves the native host and existing room", {timeout:9000}, async t => {
  const a=await runtime(t),b=await runtime(t),owner=await hello(a.config),{room,text}=await createInvitedRoom(a,owner,"Saída por conexão");
  const guest=await hello((await b.connectInvite(text)).config);await guest.request("join",{code:room.code});
  const state=await checkpoint(guest,room.id),proof=guest.roomProofs.get(room.id),next=await b.prepareSuccession({state,proof});await guest.request("successionReady",next);
  const closed=once(owner.socket,"close");owner.socket.terminate();await closed;
  const former=await hello(a.config,owner.welcome.resumeToken);
  assert.deepEqual(former.welcome.joinedRoomIds,[room.id]);assert.equal((await checkpoint(guest,room.id)).delegated,undefined);
  await former.request("update",{id:room.id,input:input("Host ainda saudável")});
  assert.equal((await checkpoint(guest,room.id,s=>s.room.name==="Host ainda saudável")).room.name,"Host ainda saudável");
  assert.equal((await guest.request("list"))[0].members.length,2);
  await a.close();
  const resumed=await b.resumeLocalRoom(room.id),current=await hello(resumed.config,resumed.resumeProof,true);
  assert.equal(current.welcome.identity.id,guest.welcome.identity.id);assert.equal((await current.request("join",{code:room.code})).ownerId,room.ownerId);
  const renewed=await current.request("invite",{roomId:room.id});assert.equal(decode(await b.makeInvite(renewed)).roomId,room.id);
});

test("replica serves only verified room artwork and drops unclaimed presence after the grace period", {timeout:22000}, async t => {
  const a = await runtime(t), b = await runtime(t), c = await runtime(t);
  const owner = await hello(a.config);
  const {room,text} = await createInvitedRoom(a,owner,"Sala com imagens");
  const image = "data:image/png;base64," + Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
  const updated = await owner.request("update",{id:room.id,input:{...input("Sala com imagens"),visual:{image}}});
  const id = updated.visual.imageId;
  const bob = await hello((await b.connectInvite(text)).config);
  const absent = await hello((await c.connectInvite(text)).config);
  await bob.request("join",{code:room.code});
  await absent.request("join",{code:room.code});
  const state = await checkpoint(bob,room.id,s => s.members.length === 3);
  const proof = bob.roomProofs.get(room.id);
  assert.ok(!JSON.stringify(state).includes("base64"));
  await assert.rejects(b.prepareSuccession({state,proof,assets:{[id]:"invalid"}}));
  const withoutArtwork = await b.prepareSuccession({state,proof});
  const prepared = await b.prepareSuccession({state,proof,assets:{[id]:image}});
  assert.equal(prepared.invitation,withoutArtwork.invitation,"late artwork keeps the same authenticated successor");
  await b.prepareSuccession({state,proof});
  await bob.request("successionReady",prepared);
  await checkpoint(bob,room.id,s => s.successorId === prepared.peerId);
  await owner.request("ping");
  await a.close();
  await b.activateSuccession({...prepared,proof});
  const elected = await hello((await b.connectInvite(prepared.invitation)).config,proof,true);
  assert.equal(elected.welcome.rooms[0].members.length,2);
  assert.equal(await elected.request("roomAsset",{roomId:room.id,assetId:id}),image);
  await new Promise(resolve => setTimeout(resolve,15100));
  assert.deepEqual((await elected.request("list"))[0].members.map(m => m.id),[elected.welcome.identity.id]);
});

test("deleting a room revokes prepared standbys before forwarding the terminal close", {timeout:8000}, async t => {
  const a = await runtime(t), b = await runtime(t), c = await runtime(t);
  const owner = await hello(a.config);
  const {room,text} = await createInvitedRoom(a,owner,"Excluir sala preparada");
  const bob = await hello((await b.connectInvite(text)).config), carol = await hello((await c.connectInvite(text)).config);
  await bob.request("join",{code:room.code});
  await carol.request("join",{code:room.code});
  const entries = [];
  for (const [runtime,client] of [[b,bob],[c,carol]]) {
    const state = await checkpoint(client,room.id,s => s.members.length === 3);
    const proof = client.roomProofs.get(room.id);
    const prepared = await runtime.prepareSuccession({state,proof});
    await client.request("successionReady",prepared);
    entries.push({runtime,client,state,proof,prepared});
  }
  await checkpoint(bob,room.id,s => s.candidates.length === 2 && s.successorId === bob.welcome.identity.id);
  const closed = entries.map(({client}) => once(client.socket,"close"));
  await owner.request("remove",{id:room.id});
  for (const [code] of await Promise.all(closed)) assert.equal(code,1008);
  for (const {runtime,state,proof,prepared} of entries) {
    await assert.rejects(runtime.activateSuccession({...prepared,proof}));
    await assert.rejects(runtime.prepareSuccession({state,proof}));
  }
});

test("an elected native standby imports the latest roster, media and artwork references before another renderer prepare", {timeout:8000}, async t => {
  const a = await runtime(t), b = await runtime(t), c = await runtime(t);
  const owner = await hello(a.config);
  const {room,text} = await createInvitedRoom(a,owner,"Sala em transição");
  const bob = await hello((await b.connectInvite(text)).config);
  await bob.request("join",{code:room.code});
  const first = await checkpoint(bob,room.id), proof = bob.roomProofs.get(room.id);
  const prepared = await b.prepareSuccession({state:first,proof});
  await bob.request("successionReady",prepared);
  await checkpoint(bob,room.id,s => s.successorId === prepared.peerId);
  const carol = await hello((await c.connectInvite(text)).config);
  await carol.request("join",{code:room.code});
  await carol.request("sharing",{roomId:room.id,sharing:true,streamId:"recent-screen"});
  const image = "data:image/png;base64," + Buffer.from([137,80,78,71,13,10,26,10,1]).toString("base64");
  await owner.request("update",{id:room.id,input:{...input("Nova aparência"),visual:{image}}});
  const latest = await checkpoint(bob,room.id,s => s.room.name === "Nova aparência");
  assert.notEqual(first.stateId,latest.stateId);
  const original = latest.members.find(m => m.identity.id === carol.welcome.identity.id);
  const close = once(bob.socket,"close");
  await a.close();
  assert.equal((await close)[0],1006);
  const active = await b.activateSuccession({roomId:room.id,stateId:latest.stateId,proof});
  const resumed = await hello((await b.connectInvite(active.invitation)).config,proof,true);
  const recovered = resumed.welcome.rooms[0], member = recovered.members.find(m => m.id === original.identity.id);
  assert.equal(recovered.name,latest.room.name);
  assert.equal(recovered.visual.imageId,latest.room.visual.imageId);
  assert.equal(member.connectionId,original.connectionId);
  assert.equal(member.streamId,"recent-screen");
});

