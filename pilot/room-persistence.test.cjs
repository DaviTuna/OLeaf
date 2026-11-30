"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { once } = require("node:events");
const { WebSocket } = require("ws");
const { createPilotServer } = require("./server.cjs");

const accessKey = "local-test-key";
const image = "data:image/png;base64,iVBORw0KGgo=";
const input = { name: "Shared room", kind: "screen", visual: { image, banner: image, color: "#555555" } };

function fixture(t) {
  const directory = fs.mkdtempSync(join(tmpdir(), "oleaf-rooms-test-"));
  const storagePath = join(directory, "rooms.json");
  let pilot;
  t.after(async () => {
    await pilot?.close();
    fs.rmSync(storagePath, { force: true });
    fs.rmdirSync(directory);
  });
  return {
    storagePath,
    async start(options = {}) {
      await pilot?.close();
      pilot = createPilotServer({ accessKey, port: 0, storagePath, ...options });
      return (await pilot.start()).port;
    },
  };
}

async function connect(port, resumeToken) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/signal`);
  await once(socket, "open");
  let sequence = 0;
  async function request(op, data = {}) {
    const id = String(++sequence);
    const reply = new Promise(resolve => {
      function receive(raw) {
        const response = JSON.parse(raw);
        if (response.id !== id) return;
        socket.off("message", receive);
        resolve(response);
      }
      socket.on("message", receive);
    });
    socket.send(JSON.stringify({ id, op, data }));
    return reply;
  }
  const hello = await request("hello", { key: accessKey, name: "Same Name", resumeToken, rejoin: true });
  assert.equal(hello.ok, true);
  return { request, welcome: hello.result };
}

test("restart preserves the invite, artwork, known rooms and owner while ending memberships", async t => {
  const store = fixture(t);
  let port = await store.start();
  let owner = await connect(port);
  const created = await owner.request("create", input);
  assert.equal(created.ok, true);
  const { id, code, visual } = created.result;
  const guest = await connect(port);
  assert.equal((await guest.request("join", { code })).ok, true);
  const token = owner.welcome.resumeToken;
  const disk = fs.readFileSync(store.storagePath, "utf8");
  assert.ok(!disk.includes(token) && !disk.includes(accessKey));
  port = await store.start();
  owner = await connect(port, token);
  assert.equal(owner.welcome.rooms[0].ownerId, owner.welcome.identity.id);
  assert.deepEqual(owner.welcome.rooms[0].members, []);
  assert.deepEqual(owner.welcome.joinedRoomIds, []);
  assert.equal(owner.welcome.activeRoomId, null);
  const returning = await connect(port, guest.welcome.resumeToken);
  assert.equal(returning.welcome.rooms[0].id, id);
  const invited = await connect(port);
  assert.deepEqual(invited.welcome.rooms, []);
  assert.equal((await invited.request("lookup", { code })).result.visual.color, "#555555");
  for (const assetId of [visual.imageId, visual.bannerId]) {
    assert.equal((await invited.request("roomAsset", { roomId: id, assetId })).result, image);
  }
  assert.equal((await invited.request("remove", { id })).error.code, "NOT_ALLOWED");
  assert.equal((await owner.request("update", { id, input: { ...input, name: "Renamed", visual } })).ok, true);
  port = await store.start();
  owner = await connect(port, token);
  assert.equal(owner.welcome.rooms[0].name, "Renamed");
  assert.equal((await owner.request("remove", { id })).ok, true);
  const fresh = await connect(await store.start());
  assert.equal((await fresh.request("lookup", { code })).error.code, "NOT_FOUND");
});

test("full banner and framing survive sharing and restart without a private source cache", {timeout:8000}, async t=>{
  const store=fixture(t);
  const banner="data:image/jpeg;base64,"+fs.readFileSync(join(__dirname,"../apps/web/public/oleaf/forest-home.jpg")).toString("base64");
  const framing={x:.18,y:.82,zoom:1.65};
  let port=await store.start(),owner=await connect(port);
  const response=await Promise.race([owner.request("create",{...input,visual:{banner,bannerFraming:framing}}),new Promise(resolve=>setTimeout(()=>resolve({ok:false,error:{message:"request timed out"}}),1500))]);
  assert.equal(response.ok,true,JSON.stringify(response.error));
  const room=response.result,guest=await connect(port);
  assert.deepEqual((await guest.request("lookup",{code:room.code})).result.visual.bannerFraming,framing);
  assert.equal((await guest.request("roomAsset",{roomId:room.id,assetId:room.visual.bannerId})).result,banner);
  port=await store.start();owner=await connect(port,owner.welcome.resumeToken);
  assert.deepEqual(owner.welcome.rooms[0].visual.bannerFraming,framing);
  assert.equal((await owner.request("roomAsset",{roomId:room.id,assetId:room.visual.bannerId})).result,banner);
});

test("write failure leaves the previous room visible and a retry works", async t => {
  const store = fixture(t);
  const owner = await connect(await store.start());
  const { result: room } = await owner.request("create", input);
  const saved = fs.readFileSync(store.storagePath);
  fs.unlinkSync(store.storagePath);
  fs.mkdirSync(store.storagePath);
  try {
    const update = await owner.request("update", { id: room.id, input: { ...input, name: "Retry" } });
    assert.equal(update.ok, false);
    assert.equal((await owner.request("list")).result[0].name, input.name);
  } finally {
    fs.rmdirSync(store.storagePath);
    fs.writeFileSync(store.storagePath, saved);
  }
  assert.equal((await owner.request("update", { id: room.id, input: { ...input, name: "Retry" } })).ok, true);
});

for (const guestFirst of [true,false]) test('idle owner checkpoints follow room changes with guest first = '+guestFirst, async t=>{
  const writes=[];
  const port=await fixture(t).start({directMode:true,onCheckpoint:state=>writes.push(state)});
  const first=await connect(port),second=await connect(port);
  const [owner,guest]=guestFirst?[second,first]:[first,second];
  const {result:idle}=await owner.request('create',{...input,join:false});
  const {result:active}=await owner.request('create',{...input,name:'Active'});
  writes.length=0;
  await owner.request('sharing',{roomId:active.id,sharing:false});
  assert.deepEqual(writes.map(s=>s.roomId),[active.id]);
  await owner.request('name',{name:'Updated owner'});
  assert.ok(writes.some(s=>s.roomId===idle.id&&s.members.some(m=>m.identity.name==='Updated owner')));
  writes.length=0;
  await owner.request('update',{id:idle.id,input:{...input,name:'Renamed idle room'}});
  assert.ok(writes.some(s=>s.roomId===idle.id&&s.room.name==='Renamed idle room'));
  const previousGrant=writes.find(s=>s.roomId===idle.id).grant;
  const clock=t.mock.method(Date,'now',()=>previousGrant.expiresAt+1);
  try {
    writes.length=0;
    await owner.request('sharing',{roomId:active.id,sharing:false});
    assert.ok(writes.some(s=>s.roomId===idle.id&&s.grant.token!==previousGrant.token));
  } finally { clock.mock.restore(); }
  writes.length=0;
  await guest.request('join',{code:idle.code});
  assert.equal(writes.filter(s=>s.roomId===idle.id&&s.members.length===2).length,2);
});

test("invalid state is preserved for recovery", t => {
  const { storagePath } = fixture(t);
  fs.writeFileSync(storagePath, "{broken");
  assert.throws(() => createPilotServer({ accessKey, storagePath }), /arquivo de salas/i);
  assert.equal(fs.readFileSync(storagePath, "utf8"), "{broken");
});
