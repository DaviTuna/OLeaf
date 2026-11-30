import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { PilotClient, type PilotConfig } from "./pilot-client";
import { RemoteRoomService } from "./remote-room-service";
import { RoomController } from "./room-controller";
const { createPilotServer } = createRequire(import.meta.url)(
  "../../../../pilot/server.cjs",
);
const storage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
};
async function controlFlow(config: PilotConfig) {
  const alice = new PilotClient(config, { storage: storage() }),
    bob = new PilotClient(config, { storage: storage() });
  const aliceRooms = new RoomController(
      new RemoteRoomService(alice),
      alice.identity,
    ),
    bobRooms = new RoomController(new RemoteRoomService(bob), bob.identity);
  let created: string | undefined;
  try {
    await Promise.all([aliceRooms.load(), bobRooms.load()]);
    expect(alice.getSnapshot().status).toBe("connected");
    expect(bob.getSnapshot().status).toBe("connected");
    await alice.setName("Davi");
    await bob.setName("Amigo");
    const room = await aliceRooms.create({
      name: `Teste ${crypto.randomUUID().slice(0, 8)}`,
      description: "Verificação da sinalização",
      kind: "screen",
      capacity: 2,
    });
    created = room.id;
    expect(aliceRooms.getSnapshot().joinedRoomIds).toEqual([]);
    await aliceRooms.join(room.code);
    await bobRooms.join(room.code);
    await vi.waitFor(
      () => expect(aliceRooms.getSnapshot().rooms[0]?.people).toHaveLength(2),
      { timeout: 10000 },
    );
    expect(bobRooms.getSnapshot().activeRoomId).toBe(room.id);
    expect(
      aliceRooms.getSnapshot().rooms[0]?.people.map((person) => person.name),
    ).toContain("Amigo");
    const signal = vi.fn();
    const offSignal = bob.onSignal(signal);
    await alice.request("signal", {
      roomId: room.id,
      target: bob.identity.id,
      kind: "offer",
      payload: { type: "offer", sdp: "v=0\r\n" },
    });
    await vi.waitFor(() => expect(signal).toHaveBeenCalledOnce(), {
      timeout: 10000,
    });
    offSignal();
    expect(signal.mock.calls[0]?.[0]?.connectionId).toMatch(/^[a-f0-9-]{36}$/);
    await alice.request("sharing", {
      sharing: true,
      sourceName: "Tela de verificação",
      streamId: "test-control-only",
    });
    await vi.waitFor(
      () =>
        expect(
          bobRooms
            .getSnapshot()
            .rooms[0]?.people.find((person) => person.id === alice.identity.id)
            ?.sharing,
        ).toBe(true),
      { timeout: 10000 },
    );
    await aliceRooms.remove(room.id);
    created = undefined;
    await vi.waitFor(
      () => expect(bobRooms.getSnapshot().activeRoomId).toBeNull(),
      { timeout: 10000 },
    );
  } finally {
    if (created && alice.getSnapshot().status === "connected")
      await alice.request("remove", { id: created }).catch(() => {});
    aliceRooms.dispose();
    bobRooms.dispose();
    alice.close();
    bob.close();
  }
}
describe("two authenticated app clients without a graphical browser", () => {
  it("hydrates identical room images once, reports failure and retries without joining", async () => {
    const accessKey="oleaf-visual-test-".repeat(3), server=createPilotServer({accessKey,port:0});
    const {port}=await server.start(),config={signalUrl:`ws://127.0.0.1:${port}/signal`,accessKey};
    const alice=new PilotClient(config,{storage:storage()}),bob=new PilotClient(config,{storage:storage()});
    const a=new RemoteRoomService(alice),b=new RemoteRoomService(bob);
    const image="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jJXcAAAAASUVORK5CYII=";
    try {
      await Promise.all([a.list(),b.list()]);
      const room=await a.create({name:"Imagens iguais",description:"",kind:"screen",visual:{color:"#63ef32",image,banner:image}});
      const request=bob.request.bind(bob);let fail=true;
      vi.spyOn(bob,"request").mockImplementation(async(op,data)=>{if(op==="roomAsset"&&fail)throw Error("network unavailable");return request(op,data)});
      await b.lookup(room.code);
      await vi.waitFor(()=>expect(bob.getSnapshot().rooms[0]?.assetError).toBeTruthy());
      expect(bob.getSnapshot().joinedRoomIds).toEqual([]);
      fail=false;bob.retryRoomAssets();
      await vi.waitFor(()=>{
        expect(bob.getSnapshot().rooms[0]?.visual?.image).toBe(image);
        expect(bob.getSnapshot().rooms[0]?.visual?.banner).toBe(image);
        expect(bob.getSnapshot().rooms[0]?.assetError).toBeUndefined();
      });
      const current=await a.lookup(room.code);
      await a.update(room.id,{name:"Só mudou o nome",description:"",kind:"screen",visual:{color:current.visual?.color,imageId:current.visual?.imageId,bannerId:current.visual?.bannerId}});
      const unchanged=await b.lookup(room.code);
      expect(unchanged.visual?.imageId).toBe(current.visual?.imageId);
      expect(unchanged.visual?.bannerId).toBe(current.visual?.bannerId);
      vi.mocked(bob.request).mockRestore();
      const icon2="data:image/png;base64,iVBORw0KGgo=",banner2="data:image/png;base64,iVBORw0KGgoA";
      const distinct=await a.create({name:"Falha independente",description:"",kind:"screen",visual:{image:icon2,banner:banner2}});
      vi.spyOn(bob,"request").mockImplementation(async(op,data)=>{
        if(op==="roomAsset"&&(data as {assetId?:string}).assetId===distinct.visual?.bannerId)throw Error("banner unavailable");
        if(op==="roomAsset")await new Promise(resolve=>setTimeout(resolve,25));
        return request(op,data);
      });
      await b.lookup(distinct.code);
      await vi.waitFor(()=>{
        const result=bob.getSnapshot().rooms.find(room=>room.id===distinct.id);
        expect(result?.visual?.image).toBe(icon2);
        expect(result?.assetError).toBeTruthy();
      });
      vi.mocked(bob.request).mockRestore();bob.retryRoomAssets();
      await vi.waitFor(()=>{
        const result=bob.getSnapshot().rooms.find(room=>room.id===distinct.id);
        expect(result?.visual?.banner).toBe(banner2);expect(result?.assetError).toBeUndefined();
      });
    } finally {alice.close();bob.close();await server.close();}
  });
  it("isolates media and leaving across joined rooms while sharing a cached profile photo", async () => {
    const accessKey = "oleaf-integration-test-".repeat(3),
      server = createPilotServer({ accessKey, port: 0 });
    const { port } = await server.start(),
      config = { signalUrl: `ws://127.0.0.1:${port}/signal`, accessKey };
    const saved = storage(),
      alice = new PilotClient(config, { storage: saved }),
      bob = new PilotClient(config, { storage: storage() });
    const aliceRooms = new RoomController(
        new RemoteRoomService(alice),
        alice.identity,
      ),
      bobRooms = new RoomController(new RemoteRoomService(bob), bob.identity);
    const avatarUrl =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jJXcAAAAASUVORK5CYII=";
    try {
      await Promise.all([aliceRooms.load(), bobRooms.load()]);
      await alice.setAvatar(avatarUrl);
      const first = await aliceRooms.create({
        name: "Primeira sala",
        description: "",
        kind: "screen",
      });
      await aliceRooms.join(first.code);
      await bobRooms.join(first.code);
      await alice.request("sharing", {
        roomId: first.id,
        kind: "screen",
        sharing: true,
        streamId: "screen-first",
      });
      const second = await aliceRooms.create({
        name: "Segunda sala",
        description: "",
        kind: "screen",
      });
      await aliceRooms.join(second.code);
      await bobRooms.join(second.code);
      await alice.request("sharing", {
        roomId: second.id,
        kind: "camera",
        sharing: true,
        streamId: "camera-second",
      });
      await vi.waitFor(() => {
        const state = bobRooms.getSnapshot(),
          inFirst = state.rooms
            .find((room) => room.id === first.id)
            ?.people.find((person) => person.id === alice.identity.id),
          inSecond = state.rooms
            .find((room) => room.id === second.id)
            ?.people.find((person) => person.id === alice.identity.id);
        expect(inFirst).toMatchObject({
          sharing: true,
          streamId: "screen-first",
          avatarUrl,
        });
        expect(inSecond).toMatchObject({
          sharing: false,
          cameraSharing: true,
          cameraStreamId: "camera-second",
          avatarUrl,
        });
      });
      await aliceRooms.focus(first.id);
      await aliceRooms.leave(second.id);
      await vi.waitFor(() =>
        expect(alice.getSnapshot().joinedRoomIds).toEqual([first.id]),
      );
      expect(aliceRooms.getSnapshot().activeRoomId).toBe(first.id);
      expect(bobRooms.getSnapshot().joinedRoomIds).toEqual([
        first.id,
        second.id,
      ]);
      await alice.setName("Nome atualizado");
      expect(alice.identity.avatarUrl).toBe(avatarUrl);
      const reloaded = new PilotClient(config, { storage: saved });
      try {
        await reloaded.connect();
        expect(reloaded.identity.avatarUrl).toBe(avatarUrl);
        expect(reloaded.getSnapshot().joinedRoomIds).toEqual([]);
      } finally {
        reloaded.close();
      }
    } finally {
      aliceRooms.dispose();
      bobRooms.dispose();
      alice.close();
      bob.close();
      await server.close();
    }
  }, 10000);
  it("creates/joins a room, receives real presence and routes control signals on loopback", async () => {
    const accessKey = "vila-integration-test-".repeat(3),
      server = createPilotServer({ accessKey, port: 0 });
    const { port } = await server.start();
    try {
      await controlFlow({
        signalUrl: `ws://127.0.0.1:${port}/signal`,
        accessKey,
      });
    } finally {
      await server.close();
    }
  }, 25000);
  it.skipIf(!process.env.VILA_TEST_REMOTE_CONFIG)(
    "repeats the control flow through the real public WSS endpoint",
    async () => {
      const config = JSON.parse(
        readFileSync(process.env.VILA_TEST_REMOTE_CONFIG!, "utf8").replace(
          /^\uFEFF/,
          "",
        ),
      );
      await controlFlow(config);
    },
    60000,
  );
});
