import { describe, expect, it, vi } from "vitest";
import { LocalRoomService } from "./local-room-service";
import { RoomController } from "./room-controller";

function fixture() {
  const values = new Map<string, string>();
  let sequence = 0;
  const options = {
    storage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
    },
    id: () => `room-${++sequence}`,
    code: () =>
      sequence === 1 ? "ABCDEFGH" : `ABCD${String(sequence).padStart(4, "2")}`,
    now: () => 1000 + sequence,
  };
  const service = new LocalRoomService(options);
  return { service, options, values, controller: new RoomController(service) };
}
async function createEntered(controller: RoomController, input: Parameters<RoomController["create"]>[0], beforeEnter?: () => void) {
  const room = await controller.create(input);
  await controller.join(room.code, beforeEnter);
  return room;
}
const input = {
  name: "Minha sala",
  description: "Uma tela para compartilhar",
  kind: "screen" as const,
  capacity: 6,
};

describe("complete local room flow", () => {
  it("starts empty and explicitly enters a created room atomically", async () => {
    const { controller } = fixture();
    await controller.load();
    expect(controller.getSnapshot().rooms).toEqual([]);
    const invalidStates: string[] = [];
    controller.subscribe(() => {
      const state = controller.getSnapshot();
      if (
        state.activeRoomId &&
        !state.rooms.some((room) => room.id === state.activeRoomId)
      )
        invalidStates.push(state.activeRoomId);
    });
    const room = await createEntered(controller, input);
    const state = controller.getSnapshot();
    expect(state.selectedRoomId).toBe(room.id);
    expect(state.activeRoomId).toBe(room.id);
    expect(state.rooms[0]?.people.map((person) => person.name)).toEqual([
      "Você",
    ]);
    expect(invalidStates).toEqual([]);
  });
  it("persists created rooms after constructing a new app instance, without auto-capturing or joining", async () => {
    const { controller, options } = fixture();
    await controller.load();
    const created = await createEntered(controller, input);
    const reopened = new RoomController(new LocalRoomService(options));
    await reopened.load();
    expect(reopened.getSnapshot().rooms[0]?.id).toBe(created.id);
    expect(reopened.getSnapshot().rooms[0]?.code).toBe(created.code);
    expect(reopened.getSnapshot().activeRoomId).toBeNull();
    expect(reopened.getSnapshot().rooms[0]?.people).toEqual([]);
  });
  it("rejects duplicate names and preserves the existing active room", async () => {
    const { controller } = fixture();
    await controller.load();
    const created = await createEntered(controller, input);
    await expect(
      createEntered(controller, { ...input, name: "  MINHA   SALA  " }),
    ).rejects.toThrow("Já existe");
    expect(controller.getSnapshot().rooms).toHaveLength(1);
    expect(controller.getSnapshot().activeRoomId).toBe(created.id);
  });
  it("edits details while keeping identity and invitation code", async () => {
    const { controller } = fixture();
    await controller.load();
    const created = await createEntered(controller, input);
    const updated = await controller.update(created.id, {
      ...input,
      name: "Cinema",
      kind: "cinema",
      capacity: 4,
    });
    expect(updated.id).toBe(created.id);
    expect(updated.code).toBe(created.code);
    expect(controller.getSnapshot().rooms[0]).toMatchObject({
      name: "Cinema",
      capacity: 4,
    });
    expect(controller.getSnapshot().activeRoomId).toBe(created.id);
  });
  it("looks up and joins a formatted invitation code, and leaves without deleting the room", async () => {
    const { controller } = fixture();
    await controller.load();
    const room = await createEntered(controller, input);
    await controller.leave();
    expect(controller.getSnapshot().rooms[0]?.people).toEqual([]);
    expect((await controller.lookup("abcd-efgh")).id).toBe(room.id);
    await controller.join(" abcd-efgh ");
    expect(controller.getSnapshot().activeRoomId).toBe(room.id);
    expect(controller.getSnapshot().selectedRoomId).toBe(room.id);
  });
  it("does not change membership or selection if a code is invalid or unknown", async () => {
    const { controller } = fixture();
    await controller.load();
    const room = await createEntered(controller, input);
    await expect(controller.join("errado")).rejects.toThrow("código");
    await expect(controller.join("ZZZZZZZZ")).rejects.toThrow("encontramos");
    expect(controller.getSnapshot().activeRoomId).toBe(room.id);
    expect(controller.getSnapshot().selectedRoomId).toBe(room.id);
  });
  it("deletes the active room and recovers a valid selection, including the last room", async () => {
    const { controller } = fixture();
    await controller.load();
    const first = await createEntered(controller, input);
    const second = await createEntered(controller, { ...input, name: "Segunda sala" });
    await controller.remove(second.id);
    expect(controller.getSnapshot().activeRoomId).toBe(first.id);
    expect(controller.getSnapshot().selectedRoomId).toBe(first.id);
    await controller.remove(first.id);
    expect(controller.getSnapshot().rooms).toEqual([]);
    expect(controller.getSnapshot().selectedRoomId).toBeNull();
  });
  it("does not report a room as created if persistent storage rejects the write", async () => {
    const { options } = fixture();
    const service = new LocalRoomService({
      ...options,
      storage: {
        getItem: () => null,
        setItem: () => {
          throw new Error("quota");
        },
      },
    });
    const controller = new RoomController(service);
    await controller.load();
    await expect(createEntered(controller, input)).rejects.toThrow("salvar");
    expect(controller.getSnapshot().rooms).toEqual([]);
    expect(controller.getSnapshot().activeRoomId).toBeNull();
    expect(controller.getSnapshot().busy).toBeNull();
  });
  it("reports corrupt saved data without silently overwriting it", async () => {
    const { values, options } = fixture();
    values.set("vila.connections.rooms.v1", "{broken");
    const controller = new RoomController(new LocalRoomService(options));
    await controller.load();
    expect(controller.getSnapshot().status).toBe("error");
    expect(values.get("vila.connections.rooms.v1")).toBe("{broken");
  });
  it("validates capacity and room names before committing", async () => {
    const { controller } = fixture();
    await controller.load();
    await expect(createEntered(controller, { ...input, name: "a" })).rejects.toThrow(
      "3",
    );
    await expect(createEntered(controller, { ...input, capacity: 50 })).rejects.toThrow(
      "2 e 6",
    );
    expect(controller.getSnapshot().rooms).toEqual([]);
  });
  it("keeps the current capture on a failed entry and stops it before committing a successful switch", async () => {
    const { controller } = fixture();
    await controller.load();
    const first = await createEntered(controller, input);
    const stop = vi.fn(() => {
      expect(controller.getSnapshot().activeRoomId).toBe(first.id);
    });
    await expect(
      createEntered(controller, { ...input, name: "a" }, stop),
    ).rejects.toThrow();
    await expect(controller.join("ZZZZZZZZ", stop)).rejects.toThrow();
    expect(stop).not.toHaveBeenCalled();
    const second = await createEntered(controller, 
      { ...input, name: "Outra sala" },
      stop,
    );
    expect(stop).toHaveBeenCalledOnce();
    expect(controller.getSnapshot().activeRoomId).toBe(second.id);
    expect(
      controller.getSnapshot().rooms.find((room) => room.id === first.id)
        ?.people,
    ).toHaveLength(1);
  });
  it("rejects overlapping mutations while an asynchronous adapter is saving", async () => {
    const { service } = fixture();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = service.create.bind(service);
    service.create = async (fields) => {
      await gate;
      return original(fields);
    };
    const controller = new RoomController(service);
    await controller.load();
    const first = createEntered(controller, input);
    expect(controller.getSnapshot().busy).toBe("create");
    await expect(
      createEntered(controller, { ...input, name: "Outra sala" }),
    ).rejects.toThrow("Aguarde");
    release();
    await first;
    expect(controller.getSnapshot().rooms).toHaveLength(1);
    expect(controller.getSnapshot().busy).toBeNull();
  });
  it("enforces ownership in the service as well as hiding management controls", async () => {
    const { service, options } = fixture();
    const room = await service.create(input);
    const visitor = new LocalRoomService({ ...options, memberId: "visitor" });
    await expect(
      visitor.update(room.id, { ...input, name: "Outro nome" }),
    ).rejects.toThrow("Somente");
    await expect(visitor.remove(room.id)).rejects.toThrow("Somente");
    expect((await service.list())[0]?.name).toBe(input.name);
  });
  it("keeps room models stable when selection changes so unchanged cards can skip rendering", async () => {
    const { controller } = fixture();
    await controller.load();
    const first = await createEntered(controller, input);
    await createEntered(controller, { ...input, name: "Outra sala" });
    const previous = controller.getSnapshot().rooms;
    controller.select(first.id);
    expect(controller.getSnapshot().selectedRoomId).toBe(first.id);
    expect(controller.getSnapshot().rooms).toBe(previous);
  });
  it("creates without capacity and separates joining, list selection, focus and scoped leaving", async () => {
    const { controller } = fixture();
    await controller.load();
    const { capacity: _capacity, ...fields } = input;
    const first = await createEntered(controller, fields),
      second = await createEntered(controller, { ...fields, name: "Outra sala" });
    expect(first.capacity).toBe(32);
    expect(controller.getSnapshot().joinedRoomIds).toEqual([
      first.id,
      second.id,
    ]);
    controller.select(first.id);
    expect(controller.getSnapshot().activeRoomId).toBe(second.id);
    await controller.focus(first.id);
    expect(controller.getSnapshot().activeRoomId).toBe(first.id);
    await controller.leave(second.id);
    expect(controller.getSnapshot().joinedRoomIds).toEqual([first.id]);
    expect(
      controller.getSnapshot().rooms.find((room) => room.id === first.id)
        ?.people,
    ).toHaveLength(1);
    await controller.join(first.code);
    expect(controller.getSnapshot().joinedRoomIds).toEqual([first.id]);
  });
});
