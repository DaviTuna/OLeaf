import { afterEach, describe, expect, it, vi } from "vitest";
import { PilotClient } from "./pilot-client";
import { RemoteRoomService } from "./remote-room-service";
import {checkpoint} from './succession-fixture';
describe('local connection profile namespace',()=>{
 it('restores the personal name when a new server endpoint creates a new session namespace',()=>{
  const values=new Map([['oleaf.profile.v1',JSON.stringify({name:'Meu nome salvo'})]]);
  const client=new PilotClient({...config,signalUrl:'ws://127.0.0.1:49998/signal'},{storage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>{values.set(k,v);}}});
  clients.push(client);expect(client.getSnapshot().name).toBe('Meu nome salvo');
 });
 it('keeps the saved name and avatar across random local backend ports',()=>{
  const scope='wss://previous.example/signal',key='vila.pilot.session.v1:'+scope;
  const values=new Map([[key,JSON.stringify({name:'Davi preservado',token:'old-token'})]]);
  const client=new PilotClient({...config,signalUrl:'ws://127.0.0.1:49999/signal',localOnly:true,profileScope:scope},{storage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>{values.set(k,v);}}});
  clients.push(client);expect(client.getSnapshot().name).toBe('Davi preservado');
 });
});

class SocketDouble extends EventTarget {
  readyState = 0;
  sent: { id: string; op: string; data: Record<string, unknown> }[] = [];
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  open() {
    this.readyState = 1;
    this.dispatchEvent(new Event("open"));
  }
  receive(data: unknown) {
    this.dispatchEvent(
      new MessageEvent("message", { data: JSON.stringify(data) }),
    );
  }
  reply(result: unknown) {
    this.receive({ id: this.sent.at(-1)!.id, ok: true, result });
  }
  close() {
    this.readyState = 3;
    this.dispatchEvent(new Event("close"));
  }
}
const config = {
  signalUrl: "ws://127.0.0.1:1471/signal",
  accessKey: "test-key-".repeat(8),
};
const room = {
  id: "room-1",
  code: "ABCDEFGH",
  ownerId: "peer-a",
  name: "Minha sala",
  description: "",
  kind: "screen",
  capacity: 2,
  createdAt: 1,
  updatedAt: 1,
  members: [],
};
const hello = {
  identity: { id: "peer-a", name: "Davi", initials: "DA", color: "gold" },
  resumeToken: "resume-test-token",
  iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }],
  rooms: [],
  activeRoomId: null,
  revision: 1,
};
const clients: PilotClient[] = [];
function setup() {
  const sockets: SocketDouble[] = [],
    values = new Map<string, string>();
  const client = new PilotClient(config, {
    storage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        values.set(key, value);
      },
    },
    socket: () => {
      const socket = new SocketDouble();
      sockets.push(socket);
      return socket as unknown as WebSocket;
    },
  });
  clients.push(client);
  return { client, sockets, values };
}
const flush = async () => {
  for (let index = 0; index < 8; index++) await Promise.resolve();
};
afterEach(() => {
  clients.splice(0).forEach((client) => client.close());
  vi.useRealTimers();
});

describe("authenticated pilot client", () => {
  it('keeps handover proof private and accepts succession only from a joined or owned room',async()=>{
    const {client,sockets}=setup();
    client.resumeSession('original-private-proof');
    const receive=vi.fn();client.onSuccession(receive);
    const connected=client.connect();sockets[0]!.open();
    expect(sockets[0]!.sent[0]!.data).toMatchObject({resumeToken:'original-private-proof',handover:true});
    sockets[0]!.reply({...hello,resumeToken:'original-private-proof',rooms:[{...room,id:'room',members:[]}],joinedRoomIds:['room'],activeRoomId:'room'});await connected;
    expect(client.getSessionProof()).toBe('original-private-proof');
    sockets[0]!.receive({event:'succession',data:checkpoint()});expect(receive).toHaveBeenCalledOnce();
    sockets[0]!.receive({event:'succession',data:{...checkpoint(),roomId:'foreign'}});expect(receive).toHaveBeenCalledOnce();
    expect(JSON.stringify(client.getSnapshot())).not.toContain('original-private-proof');
    expect(()=>client.resumeSession('another-proof')).toThrow();
  });
  it('keeps a remote hello out of the personal profile and never accepts external ICE in direct mode',async()=>{
    const values=new Map([['oleaf.profile.v1',JSON.stringify({name:'Meu perfil'})]]),socket=new SocketDouble();
    const client=new PilotClient({...config,direct:true,profileScope:'oleaf.direct.remote.room.grant'},{storage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>{values.set(k,v);}},socket:()=>socket as unknown as WebSocket});clients.push(client);
    const connecting=client.connect();socket.open();socket.reply({...hello,identity:{...hello.identity,name:'Nome imposto pelo host'}});await connecting;
    expect(JSON.parse(values.get('oleaf.profile.v1')!).name).toBe('Meu perfil');
    expect(client.getSnapshot().iceServers).toEqual([]);
    expect([...values.keys()]).toContain('vila.pilot.session.v1:oleaf.direct.remote.room.grant');
  });
  it("hydrates cached avatar assets in room responses and keeps them across name updates", async () => {
    const { client, sockets, values } = setup(),
      service = new RemoteRoomService(client);
    const connecting = client.connect();
    sockets[0]!.open();
    sockets[0]!.reply(hello);
    await connecting;
    const avatarUrl =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jJXcAAAAASUVORK5CYII=",
      avatarId = "a".repeat(64);
    const setting = client.setAvatar(avatarUrl);
    await flush();
    sockets[0]!.receive({ event: "avatar", data: { id: avatarId, avatarUrl } });
    sockets[0]!.reply({ ...hello.identity, avatarId });
    await setting;
    expect(client.identity.avatarUrl).toBe(avatarUrl);
    expect([...values.values()].join()).toContain(avatarUrl);
    const listing = service.list();
    await flush();
    sockets[0]!.reply([
      { ...room, members: [{ ...hello.identity, avatarId }] },
    ]);
    expect((await listing)[0]?.members?.[0]?.avatarUrl).toBe(avatarUrl);
    const naming = client.setName("Outro nome");
    await flush();
    sockets[0]!.reply({ ...hello.identity, name: "Outro nome", avatarId });
    await naming;
    expect(client.identity.avatarUrl).toBe(avatarUrl);
    const removing = client.setAvatar(null);
    await flush();
    sockets[0]!.reply(hello.identity);
    await removing;
    expect(client.identity.avatarUrl).toBeUndefined();
    await expect(
      client.setAvatar("https://photo.example/a.png"),
    ).rejects.toThrow("foto");
  });
  it("accepts signaling for joined rooms independently of focus and scopes service leave", async () => {
    const { client, sockets } = setup(),
      service = new RemoteRoomService(client);
    const connecting = client.connect();
    sockets[0]!.open();
    sockets[0]!.reply(hello);
    await connecting;
    const second = {
      ...room,
      id: "room-2",
      members: [{ ...hello.identity, id: "peer-b" }],
    };
    sockets[0]!.receive({
      event: "snapshot",
      data: {
        rooms: [second, room],
        activeRoomId: room.id,
        joinedRoomIds: [room.id, second.id],
        revision: 2,
      },
    });
    const listener = vi.fn();
    client.onSignal(listener);
    sockets[0]!.receive({
      event: "signal",
      data: {
        roomId: second.id,
        from: "peer-b",
        kind: "offer",
        payload: { type: "offer", sdp: "v=0" },
      },
    });
    expect(listener).toHaveBeenCalledOnce();
    const leaving = service.leave(second.id);
    await flush();
    expect(sockets[0]!.sent.at(-1)?.data).toEqual({ roomId: second.id });
    sockets[0]!.reply(null);
    await leaving;
  });
  it("requests a missing photo asset once and hydrates the existing roster when it arrives", async () => {
    const { client, sockets } = setup();
    const connecting = client.connect();
    sockets[0]!.open();
    sockets[0]!.reply(hello);
    await connecting;
    const avatarId = "b".repeat(64),
      avatarUrl =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jJXcAAAAASUVORK5CYII=";
    sockets[0]!.receive({
      event: "snapshot",
      data: {
        rooms: [
          { ...room, members: [{ ...hello.identity, id: "friend", avatarId }] },
        ],
        joinedRoomIds: [room.id],
        activeRoomId: room.id,
        revision: 2,
      },
    });
    await flush();
    expect(sockets[0]!.sent.at(-1)).toMatchObject({
      op: "avatarAsset",
      data: { avatarId },
    });
    sockets[0]!.receive({ event: "avatar", data: { id: avatarId, avatarUrl } });
    sockets[0]!.reply(null);
    await flush();
    expect(client.getSnapshot().rooms[0]?.members?.[0]?.avatarUrl).toBe(
      avatarUrl,
    );
    expect(
      sockets[0]!.sent.filter((message) => message.op === "avatarAsset"),
    ).toHaveLength(1);
  });
  it("authenticates before room operations and uses the server-issued identity", async () => {
    const { client, sockets } = setup();
    const service = new RemoteRoomService(client);
    const loading = service.list();
    sockets[0]!.open();
    expect(sockets[0]!.sent[0]?.op).toBe("hello");
    expect(sockets[0]!.sent[0]?.data.key).toBe(config.accessKey);
    sockets[0]!.reply(hello);
    await flush();
    sockets[0]!.reply([]);
    await expect(loading).resolves.toEqual([]);
    expect(client.identity.id).toBe("peer-a");
    expect(client.getSnapshot().status).toBe("connected");
  });
  it("propagates snapshots and bounded server failures without optimistic success", async () => {
    const { client, sockets } = setup();
    const connecting = client.connect();
    sockets[0]!.open();
    sockets[0]!.reply(hello);
    await connecting;
    sockets[0]!.receive({
      event: "snapshot",
      data: { rooms: [room], activeRoomId: room.id, revision: 3 },
    });
    expect(client.getSnapshot().activeRoomId).toBe(room.id);
    sockets[0]!.receive({
      event: "snapshot",
      data: { rooms: [], activeRoomId: null, revision: 2 },
    });
    expect(client.getSnapshot().activeRoomId).toBe(room.id);
    const joining = client.request("join", { code: "ZZZZZZZZ" });
    await flush();
    sockets[0]!.receive({
      id: sockets[0]!.sent.at(-1)!.id,
      ok: false,
      error: { code: "ROOM_FULL", message: "A sala está cheia." },
    });
    await expect(joining).rejects.toThrow("cheia");
    expect(client.getSnapshot().activeRoomId).toBe(room.id);
  });
  it("clears membership on lost signaling and reconnects without replaying mutations", async () => {
    vi.useFakeTimers();
    const { client, sockets } = setup();
    const connecting = client.connect();
    sockets[0]!.open();
    sockets[0]!.reply({ ...hello, rooms: [room], activeRoomId: room.id });
    await connecting;
    sockets[0]!.close();
    expect(client.getSnapshot().activeRoomId).toBeNull();
    expect(client.getSnapshot().status).toBe("reconnecting");
    await vi.advanceTimersByTimeAsync(1100);
    sockets[1]!.open();
    expect(sockets[1]!.sent[0]?.data.resumeToken).toBe(hello.resumeToken);
    expect(sockets[1]!.sent[0]?.data.rejoin).toBe(true);
    sockets[1]!.reply({ ...hello, revision: 4 });
    await flush();
    expect(sockets[1]!.sent.map((message) => message.op)).toEqual(["hello"]);
  });
  it("times out an unanswered mutation and releases pending requests on disposal", async () => {
    vi.useFakeTimers();
    const { client, sockets } = setup();
    const connecting = client.connect();
    sockets[0]!.open();
    sockets[0]!.reply(hello);
    await connecting;
    const request = client.request("create", {});
    const assertion = expect(request).rejects.toThrow("resposta");
    await vi.advanceTimersByTimeAsync(16000);
    await assertion;
    const leaving = client.request("leave", {});
    await flush();
    const closed = expect(leaving).rejects.toThrow();
    client.close();
    await closed;
  });
  it("rejects insecure remote URLs before opening a socket", () => {
    expect(
      () =>
        new PilotClient({ ...config, signalUrl: "ws://example.com/signal" }),
    ).toThrow("segura");
  });
});
