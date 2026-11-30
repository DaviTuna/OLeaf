import { createRequire } from "node:module";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomRecord } from "./rooms";

type Identity = { id: string; name: string; initials: string; color: string };
type Snapshot = {
  rooms: RoomRecord[];
  activeRoomId: string | null;
  joinedRoomIds: string[];
  revision: number;
};
type Welcome = Snapshot & {
  identity: Identity;
  resumeToken: string;
  iceServers: RTCIceServer[];
};
type Reply<R> =
  | { id: string | null; ok: true; result: R }
  | { id: string | null; ok: false; error: { code: string; message: string } };
type Pilot = {
  start(): Promise<{ url: string; port: number }>;
  close(): Promise<void>;
};

const require = createRequire(import.meta.url);
const PilotSocket: new (
  url: string,
  options?: { origin?: string },
) => WebSocket = require("ws");
const key = "test-only-vila-pilot-key";
const input = {
  name: "Minha sala",
  kind: "screen",
  capacity: 2,
  description: "",
};
const stun = [{ urls: "stun:stun.example.test" }];

function unwrap<R>(reply: Reply<R>): R {
  if (!reply.ok) throw new Error(reply.error.message);
  return reply.result;
}

class Client {
  private nextId = 0;
  private messages: unknown[] = [];
  readonly closed: Promise<CloseEvent>;

  constructor(private socket: WebSocket) {
    socket.addEventListener("message", (event) =>
      this.messages.push(JSON.parse(String(event.data))),
    );
    this.closed = new Promise((resolve) =>
      socket.addEventListener("close", resolve, { once: true }),
    );
  }

  private async take<T>(matches: (value: T) => boolean): Promise<T> {
    return vi.waitFor(
      () => {
        const index = this.messages.findIndex((message) =>
          matches(message as T),
        );
        expect(index).toBeGreaterThanOrEqual(0);
        return this.messages.splice(index, 1)[0] as T;
      },
      { interval: 5 },
    );
  }

  async request<R = null>(op: string, data: object = {}): Promise<Reply<R>> {
    const id = String(++this.nextId);
    this.socket.send(JSON.stringify({ id, op, data }));
    return this.take<Reply<R>>((message) => message.id === id);
  }

  async hello(name: string, resumeToken?: string, rejoin?: boolean) {
    return unwrap(
      await this.request<Welcome>("hello", { key, name, resumeToken, rejoin }),
    );
  }

  async snapshot(matches: (value: Snapshot) => boolean) {
    return (
      await this.take<{ event: string; data: Snapshot }>(
        (message) => message.event === "snapshot" && matches(message.data),
      )
    ).data;
  }

  async signal() {
    return (
      await this.take<{ event: string; data: unknown }>(
        (message) => message.event === "signal",
      )
    ).data;
  }

  avatars() {
    const assets = this.messages.filter(
      (message) => (message as { event?: string }).event === "avatar",
    );
    this.messages = this.messages.filter(
      (message) => (message as { event?: string }).event !== "avatar",
    );
    return assets;
  }

  async malformed() {
    this.socket.send("{");
    return this.take<Reply<null>>((message) => message.id === null);
  }

  sendOversizedFrame() {
    this.socket.send("a".repeat(2 * 1024 * 1024 + 1));
  }

  async close() {
    this.socket.close();
    await this.closed;
  }
}

let pilot: Pilot | undefined;
let url: string;
let port: number;

beforeEach(async () => {
  const { createPilotServer } = require("../../../../pilot/server.cjs") as {
    createPilotServer(options: {
      accessKey: string;
      iceServers: RTCIceServer[];
      port: number;
    }): Pilot;
  };
  pilot = createPilotServer({ accessKey: key, iceServers: stun, port: 0 });
  ({ url, port } = await pilot.start());
});

afterEach(async () => {
  await pilot?.close();
  pilot = undefined;
});

async function socket(origin?: string, path = "/signal") {
  const ws = new PilotSocket(`ws://127.0.0.1:${port}${path}`, { origin });
  return new Promise<Client>((resolve, reject) => {
    ws.addEventListener("open", () => resolve(new Client(ws)), { once: true });
    ws.addEventListener(
      "error",
      () => reject(new Error("WebSocket rejeitado")),
      { once: true },
    );
  });
}

async function person(name: string) {
  const client = await socket("http://127.0.0.1:1470");
  return { client, welcome: await client.hello(name) };
}

async function create(client: Client, name = input.name) {
  return unwrap(await client.request<RoomRecord>("create", { ...input, name }));
}

function error(code: string) {
  return { ok: false, error: { code, message: expect.any(String) } };
}

describe("Vila pilot server", () => {
  it("shares current room identity through an invitation without joining and restricts image access", async () => {
    const owner = await person("Davi"), guest = await person("Amigo"), stranger = await person("Outra");
    const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1cAAAAASUVORK5CYII=";
    const room = unwrap(await owner.client.request<RoomRecord>("create", {...input, visual:{color:"#63ef32",icon:"cinema",image,banner:image}}));
    const view = unwrap(await guest.client.request<RoomRecord>("lookup",{code:room.code}));
    expect(view.visual?.color).toBe("#63EF32");
    expect(view.members).toHaveLength(1);
    expect(view.visual?.image).toBeUndefined();
    expect(view.visual?.imageId).toMatch(/^[a-f0-9]{64}$/);
    expect(unwrap(await guest.client.request("roomAsset",{roomId:room.id,assetId:view.visual?.imageId}))).toBe(image);
    expect(await stranger.client.request("roomAsset",{roomId:room.id,assetId:view.visual?.imageId})).toMatchObject(error("NOT_ALLOWED"));
    expect(await guest.client.request("update",{id:room.id,input:{...input,visual:{color:"#ff0000"}}})).toMatchObject(error("NOT_ALLOWED"));
    unwrap(await owner.client.request("update",{id:room.id,input:{...input,visual:{color:"#528dff"}}}));
    const updated = unwrap(await guest.client.request<RoomRecord>("lookup",{code:room.code}));
    expect(updated.visual?.color).toBe("#528DFF");
    expect(updated.visual?.imageId).toBeUndefined();
    await owner.client.close(); await guest.client.close(); await stranger.client.close();
  });
  it("keeps room memberships, focus and camera/screen publication independent", async () => {
    const owner = await person("Davi"),
      guest = await person("Amigo"),
      outsider = await person("Outra");
    const first = unwrap(
      await owner.client.request<RoomRecord>("create", {
        name: "Sala primeira",
        kind: "screen",
      }),
    );
    expect(first.capacity).toBe(32);
    unwrap(await guest.client.request("join", { code: first.code }));
    unwrap(
      await owner.client.request("sharing", {
        roomId: first.id,
        sharing: true,
        streamId: "screen-one",
      }),
    );
    const second = await create(owner.client, "Sala segunda");
    unwrap(await guest.client.request("join", { code: second.code }));
    const joined = await owner.client.snapshot(
      (value) => value.joinedRoomIds?.length === 2,
    );
    expect(
      joined.rooms.find((room) => room.id === first.id)?.members?.[0],
    ).toMatchObject({ sharing: true, streamId: "screen-one" });
    expect(
      joined.rooms.find((room) => room.id === second.id)?.members?.[0],
    ).not.toHaveProperty("streamId");
    unwrap(
      await owner.client.request("sharing", {
        roomId: first.id,
        kind: "camera",
        sharing: true,
        streamId: "camera-one",
      }),
    );
    const camera = await owner.client.snapshot((value) =>
      value.rooms.some((room) =>
        room.members?.some((member) => member.cameraSharing),
      ),
    );
    expect(
      camera.rooms.find((room) => room.id === first.id)?.members?.[0],
    ).toMatchObject({ streamId: "screen-one", cameraStreamId: "camera-one" });
    expect(
      await outsider.client.request("sharing", {
        roomId: first.id,
        sharing: false,
      }),
    ).toMatchObject(error("NOT_ALLOWED"));
    const signal = {
      roomId: first.id,
      target: guest.welcome.identity.id,
      kind: "offer",
      payload: { type: "offer", sdp: "v=0" },
    };
    unwrap(await owner.client.request("signal", signal));
    expect(await guest.client.signal()).toMatchObject({ roomId: first.id });
    unwrap(await owner.client.request("leave", { roomId: first.id }));
    const left = await owner.client.snapshot(
      (value) =>
        value.joinedRoomIds?.length === 1 && value.activeRoomId === second.id,
    );
    expect(left.joinedRoomIds).toEqual([second.id]);
    expect(await owner.client.request("signal", signal)).toMatchObject(
      error("NOT_ALLOWED"),
    );
  });

  it("validates and content-addresses avatars without embedding them in room snapshots", async () => {
    const owner = await person("Davi");
    await create(owner.client);
    const avatar =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jJXcAAAAASUVORK5CYII=";
    const identity = unwrap(
      await owner.client.request<Identity & { avatarId: string }>("avatar", {
        avatarUrl: avatar,
      }),
    );
    expect(identity.avatarId).toMatch(/^[a-f0-9]{64}$/);
    const state = await owner.client.snapshot((value) =>
      value.rooms.some((room) =>
        room.members?.some((member) => member.avatarId === identity.avatarId),
      ),
    );
    expect(JSON.stringify(state)).not.toContain("base64");
    expect(owner.client.avatars()).toHaveLength(1);
    expect(
      await owner.client.request("avatar", {
        avatarUrl: "data:image/svg+xml;base64,PHN2Zz4=",
      }),
    ).toMatchObject(error("INVALID_AVATAR"));
    expect(
      await owner.client.request("avatar", {
        avatarUrl: `data:image/png;base64,${"a".repeat(45000)}`,
      }),
    ).toMatchObject(error("INVALID_AVATAR"));
    const renamed = unwrap(
      await owner.client.request<Identity & { avatarId: string }>("name", {
        name: "Novo nome",
      }),
    );
    expect(renamed.avatarId).toBe(identity.avatarId);
    await owner.client.snapshot((value) =>
      value.rooms.some((room) =>
        room.members?.some((member) => member.name === "Novo nome"),
      ),
    );
    expect(owner.client.avatars()).toHaveLength(0);
    const resumed = await socket();
    expect(
      (await resumed.hello("Novo nome", owner.welcome.resumeToken)).identity,
    ).toMatchObject({ avatarId: identity.avatarId });
    expect(resumed.avatars()).toHaveLength(1);
  });
  it("delivers TURN only after authentication and keeps health free of credentials", async () => {
    await pilot?.close();
    const turn = {
      urls: [
        "turn:relay.example.test:80?transport=udp",
        "turns:relay.example.test:443?transport=tcp",
      ],
      username: "test-relay-user",
      credential: "test-only-turn-credential",
    };
    const { createPilotServer } = require("../../../../pilot/server.cjs");
    pilot = createPilotServer({
      accessKey: key,
      iceServers: [...stun, turn],
      port: 0,
    });
    ({ url, port } = await pilot!.start());
    const report = await (await fetch(`${url}/health`)).json();
    expect(report).toEqual({ ok: true, protocol: 1, turn: true });
    expect(JSON.stringify(report)).not.toContain(turn.credential);
    const unauthenticated = await socket();
    expect(await unauthenticated.request("list")).toMatchObject(
      error("UNAUTHORIZED"),
    );
    await unauthenticated.close();
    const owner = await person("Davi");
    const friend = await person("Amigo");
    expect(owner.welcome.iceServers).toEqual([...stun, turn]);
    expect(friend.welcome.iceServers).toEqual([...stun, turn]);
  });

  it("serves only a minimal health report and the signaling upgrade", async () => {
    expect(await (await fetch(`${url}/health`)).json()).toEqual({
      ok: true,
      protocol: 1,
      turn: false,
    });
    expect((await fetch(`${url}/`)).status).toBe(404);
    await expect(socket("https://outside.example.test")).rejects.toThrow(
      "WebSocket rejeitado",
    );
    await expect(socket(undefined, "/other")).rejects.toThrow(
      "WebSocket rejeitado",
    );
  });

  it("requires the access key before exposing any signaling data", async () => {
    const client = await socket();
    expect(await client.request("list")).toMatchObject(error("UNAUTHORIZED"));
    expect(
      await client.request("hello", { key: "invalid", name: "Davi" }),
    ).toMatchObject(error("UNAUTHORIZED"));
    await client.closed;
    const { welcome } = await person(" Davi  Tuna ");
    expect(welcome).toMatchObject({
      identity: {
        id: expect.any(String),
        name: "Davi Tuna",
        initials: "DT",
        color: expect.any(String),
      },
      resumeToken: expect.any(String),
      rooms: [],
      activeRoomId: null,
      iceServers: stun,
    });
  });

  it("exposes rooms only after ownership or a successful invitation lookup", async () => {
    const owner = await person("Davi");
    const guest = await person("Amigo");
    const outsider = await person("Outra");
    const room = await create(owner.client);
    expect(room).toMatchObject({
      ownerId: owner.welcome.identity.id,
      code: expect.stringMatching(/^[A-HJ-NP-Z2-9]{8}$/),
    });
    expect(unwrap(await guest.client.request("list"))).toEqual([]);
    const formattedCode = `${room.code.slice(0, 4)}-${room.code.slice(4).toLowerCase()}`;
    expect(
      unwrap(await guest.client.request("lookup", { code: formattedCode })),
    ).toMatchObject({ id: room.id });
    expect(unwrap(await guest.client.request("list"))).toMatchObject([
      { id: room.id },
    ]);
    expect(unwrap(await outsider.client.request("list"))).toEqual([]);
    const joined = unwrap(
      await guest.client.request<RoomRecord>("join", { code: room.code }),
    );
    const snapshot = await owner.client.snapshot((value) =>
      value.rooms.some((entry) => entry.members?.length === 2),
    );
    expect(snapshot).toMatchObject({ activeRoomId: room.id, rooms: [joined] });
  });

  it("admits one competing guest and preserves the other guest's previous room", async () => {
    const owner = await person("Davi");
    const left = await person("Amigo");
    const right = await person("Outra");
    const target = await create(owner.client);
    const previousRooms = await Promise.all([
      create(left.client, "Sala esquerda"),
      create(right.client, "Sala direita"),
    ]);
    const replies = await Promise.all(
      [left.client, right.client].map((client) =>
        client.request("join", { code: target.code }),
      ),
    );
    expect(replies.filter((reply) => reply.ok)).toHaveLength(1);
    const loserIndex = replies.findIndex((reply) => !reply.ok);
    expect(replies[loserIndex]).toMatchObject(error("ROOM_FULL"));
    const loser = loserIndex === 0 ? left : right;
    const previous = loserIndex === 0 ? previousRooms[0] : previousRooms[1];
    expect(
      unwrap(await loser.client.request<RoomRecord[]>("list")).find(
        (room) => room.id === previous.id,
      )?.members,
    ).toMatchObject([{ id: loser.welcome.identity.id }]);
  });

  it("lets only the owner update or remove a room", async () => {
    const owner = await person("Davi");
    const guest = await person("Amigo");
    const room = await create(owner.client);
    unwrap(await guest.client.request("join", { code: room.code }));
    const renamed = { ...input, name: "Sala renovada" };
    expect(
      await guest.client.request("update", { id: room.id, input: renamed }),
    ).toMatchObject(error("NOT_ALLOWED"));
    expect(await guest.client.request("remove", { id: room.id })).toMatchObject(
      error("NOT_ALLOWED"),
    );
    expect(
      unwrap(
        await owner.client.request("update", { id: room.id, input: renamed }),
      ),
    ).toMatchObject({ name: renamed.name });
    unwrap(await owner.client.request("remove", { id: room.id }));
    await guest.client.snapshot(
      (value) => value.activeRoomId === null && value.rooms.length === 0,
    );
  });

  it("forwards validated signaling only to an active peer in the same room", async () => {
    const owner = await person("Davi");
    const guest = await person("Amigo");
    const other = await person("Outra");
    const room = await create(owner.client);
    unwrap(await guest.client.request("join", { code: room.code }));
    const payload = { type: "offer", sdp: "v=0\r\n" };
    const signal = {
      roomId: room.id,
      target: guest.welcome.identity.id,
      kind: "offer",
      payload,
    };
    expect(await other.client.request("signal", signal)).toMatchObject(
      error("NOT_ALLOWED"),
    );
    expect(
      await owner.client.request("signal", {
        ...signal,
        target: other.welcome.identity.id,
      }),
    ).toMatchObject(error("NOT_ALLOWED"));
    expect(
      await owner.client.request("signal", {
        ...signal,
        payload: { ...payload, sdp: "a".repeat(96 * 1024 + 1) },
      }),
    ).toMatchObject(error("INVALID_SIGNAL"));
    expect(
      await owner.client.request("signal", {
        ...signal,
        kind: "ice",
        payload: { candidate: "a".repeat(4096) },
      }),
    ).toMatchObject(error("INVALID_SIGNAL"));
    const ownerMember = room.members?.[0] as
      | { connectionId?: string }
      | undefined;
    expect(ownerMember?.connectionId).toEqual(expect.any(String));
    unwrap(
      await owner.client.request("signal", {
        ...signal,
        from: other.welcome.identity.id,
        connectionId: "spoofed",
      }),
    );
    expect(await guest.client.signal()).toEqual({
      roomId: room.id,
      from: owner.welcome.identity.id,
      connectionId: ownerMember?.connectionId,
      kind: "offer",
      payload,
    });
  });

  it("publishes sharing and disconnect presence with newer snapshot revisions", async () => {
    const owner = await person("Davi");
    const guest = await person("Amigo");
    const room = await create(owner.client);
    unwrap(await guest.client.request("join", { code: room.code }));
    const joined = await owner.client.snapshot(
      (value) => value.rooms[0]?.members?.length === 2,
    );
    unwrap(
      await guest.client.request("sharing", {
        sharing: true,
        sourceName: "Tela 1",
        streamId: "stream-one",
      }),
    );
    const shared = await owner.client.snapshot(
      (value) => value.revision > joined.revision,
    );
    expect(shared.rooms[0]?.members).toMatchObject([
      {},
      { sharing: true, sourceName: "Tela 1", streamId: "stream-one" },
    ]);
    unwrap(
      await guest.client.request("sharing", {
        sharing: false,
        sourceName: "Tela 1",
        streamId: "stream-one",
      }),
    );
    const stopped = await owner.client.snapshot(
      (value) => value.revision > shared.revision,
    );
    expect(stopped.rooms[0]?.members?.[1]).not.toHaveProperty("streamId");
    await guest.client.close();
    const departed = await owner.client.snapshot(
      (value) => value.revision > stopped.revision,
    );
    expect(departed.rooms[0]?.members).toMatchObject([
      { id: owner.welcome.identity.id },
    ]);
  });

  it("resumes identity and only rejoins a room on explicit reconnect", async () => {
    const owner = await person("Davi");
    const guest = await person("Amigo");
    const room = await create(owner.client);
    unwrap(await guest.client.request("join", { code: room.code }));
    const joined = await owner.client.snapshot(
      (value) => value.rooms[0]?.members?.length === 2,
    );
    const renamed = unwrap(
      await guest.client.request<Identity>("name", { name: "Outro Nome" }),
    );
    const transient = await socket();
    const resumed = await transient.hello(
      "Outro Nome",
      guest.welcome.resumeToken,
      true,
    );
    expect((await guest.client.closed).code).toBe(4001);
    expect(resumed).toMatchObject({
      identity: renamed,
      activeRoomId: room.id,
      rooms: [{ id: room.id }],
    });
    const disconnected = await owner.client.snapshot(
      (value) =>
        value.revision > joined.revision &&
        value.rooms[0]?.members?.length === 1,
    );
    const rejoined = await owner.client.snapshot(
      (value) =>
        value.revision > disconnected.revision &&
        value.rooms[0]?.members?.length === 2,
    );
    const oldMember = joined.rooms[0]?.members?.[1] as
      | { connectionId?: string }
      | undefined;
    expect(oldMember?.connectionId).toEqual(expect.any(String));
    expect(rejoined.rooms[0]?.members?.[1]).toMatchObject({
      id: renamed.id,
      connectionId: expect.any(String),
    });
    expect(rejoined.rooms[0]?.members?.[1]).not.toMatchObject({
      connectionId: oldMember?.connectionId,
    });
    const reopened = await socket();
    const fresh = await reopened.hello("Outro Nome", resumed.resumeToken);
    await transient.closed;
    expect(fresh).toMatchObject({
      identity: renamed,
      activeRoomId: null,
      rooms: [{ id: room.id }],
    });
    const next = await socket();
    const newIdentity = await next.hello("Outro Nome", "expired-token");
    expect(newIdentity.identity.id).not.toBe(renamed.id);
  });

  it("rejects malformed requests and invalid room fields without mutating state", async () => {
    const { client } = await person("Davi");
    expect(await client.malformed()).toMatchObject(error("INVALID_REQUEST"));
    expect(await client.request("other")).toMatchObject(
      error("UNKNOWN_OPERATION"),
    );
    expect(
      await client.request("create", { ...input, capacity: 7 }),
    ).toMatchObject(error("INVALID_CAPACITY"));
    expect(await client.request("lookup", { code: "invalid" })).toMatchObject(
      error("INVALID_CODE"),
    );
    expect(unwrap(await client.request("list"))).toEqual([]);
  });

  it("limits code guesses on each pilot session", async () => {
    const { client } = await person("Davi");
    for (let attempt = 0; attempt < 8; attempt++) {
      expect(
        await client.request("lookup", { code: "AAAAAAAA" }),
      ).toMatchObject(error("NOT_FOUND"));
    }
    expect(await client.request("lookup", { code: "AAAAAAAA" })).toMatchObject(
      error("RATE_LIMITED"),
    );
  });

  it("closes a socket that exceeds the frame limit", async () => {
    const { client } = await person("Davi");
    client.sendOversizedFrame();
    expect((await client.closed).code).toBe(1009);
    expect(await (await fetch(`${url}/health`)).json()).toEqual({
      ok: true,
      protocol: 1,
      turn: false,
    });
  });

  it("releases its HTTP listener and all active sockets when stopped", async () => {
    const { client } = await person("Davi");
    await pilot?.close();
    await client.closed;
    await expect(fetch(`${url}/health`)).rejects.toThrow();
  });
});
