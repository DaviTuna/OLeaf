import {
  localIdentity,
  roomErrorMessage,
  roomKinds,
  RoomError,
  type Room,
  type RoomInput,
  type RoomRecord,
  type RoomService,
} from "./rooms";
type Operation = "create" | "join" | "leave" | "update" | "delete" | "focus";
export type RoomSnapshot = {
  rooms: Room[];
  selectedRoomId: string | null;
  activeRoomId: string | null;
  joinedRoomIds: string[];
  status: "loading" | "ready" | "error";
  busy: Operation | null;
  error: string;
};

export class RoomController {
  private records: RoomRecord[] = [];
  private renderedRecords: RoomRecord[] | null = null;
  private snapshot: RoomSnapshot = {
    rooms: [],
    selectedRoomId: null,
    activeRoomId: null,
    joinedRoomIds: [],
    status: "loading",
    busy: null,
    error: "",
  };
  private listeners = new Set<() => void>();
  private loading: Promise<void> | null = null;
  private unwatch: (() => void) | null = null;
  private syncGeneration = 0;
  constructor(
    private readonly service: RoomService,
    private readonly identity = localIdentity,
  ) {}
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(next: Partial<RoomSnapshot>) {
    const state = { ...this.snapshot, ...next };
    const selectedRoomId = this.records.some(
      (room) => room.id === state.selectedRoomId,
    )
      ? state.selectedRoomId
      : (this.records[0]?.id ?? null);
    const joinedRoomIds = [...new Set(state.joinedRoomIds)].filter((id) =>
      this.records.some((room) => room.id === id),
    );
    const activeRoomId = joinedRoomIds.includes(state.activeRoomId ?? "")
      ? state.activeRoomId
      : null;
    const rooms =
      this.renderedRecords === this.records &&
      joinedRoomIds.join(",") === this.snapshot.joinedRoomIds.join(",")
        ? this.snapshot.rooms
        : this.records.map((room) => ({
            ...room,
            label: roomKinds.find((kind) => kind.value === room.kind)!
              .description,
            people: room.members
              ? room.members.map((person) =>
                  person.id === (room.selfId ?? this.identity.id)
                    ? { ...person, name: "Você" }
                    : person,
                )
              : joinedRoomIds.includes(room.id)
                ? [this.identity]
                : [],
            canManage: room.ownerId === (room.selfId ?? this.identity.id),
          }));
    this.renderedRecords = this.records;
    this.snapshot = {
      ...state,
      rooms,
      selectedRoomId,
      activeRoomId,
      joinedRoomIds,
    };
    this.listeners.forEach((listener) => listener());
  }
  load = (): Promise<void> => {
    if (!this.unwatch && this.service.watch)
      this.unwatch = this.service.watch((sync) => {
        this.syncGeneration++;
        this.records = sync.rooms;
        this.publish({
          activeRoomId: sync.activeRoomId,
          joinedRoomIds:
            sync.joinedRoomIds ??
            (sync.activeRoomId ? [sync.activeRoomId] : []),
          status: sync.error ? "error" : "ready",
          error: sync.error,
        });
      });
    if (this.loading) return this.loading;
    const generation = this.syncGeneration;
    this.publish({ status: "loading", error: "" });
    this.loading = this.service
      .list()
      .then((records) => {
        if (generation === this.syncGeneration) {
          this.records = records;
          this.publish({ status: "ready" });
        }
      })
      .catch((error) => {
        this.publish({ status: "error", error: roomErrorMessage(error) });
      })
      .finally(() => {
        this.loading = null;
      });
    return this.loading;
  };
  dispose = () => {
    this.unwatch?.();
    this.unwatch = null;
  };
  select = (id: string) => {
    if (
      id !== this.snapshot.selectedRoomId &&
      this.records.some((room) => room.id === id)
    )
      this.publish({ selectedRoomId: id });
  };
  lookup = (code: string) => this.service.lookup(code);
  private async run<T>(
    operation: Operation,
    action: () => Promise<T>,
    commit: (result: T) => Partial<RoomSnapshot>,
  ): Promise<T> {
    if (this.snapshot.busy || this.snapshot.status === "loading")
      throw new RoomError("BUSY", "Aguarde a operação atual terminar.");
    this.publish({ busy: operation });
    try {
      const result = await action();
      const next = commit(result);
      this.publish({ ...next, busy: null });
      return result;
    } catch (error) {
      this.publish({ busy: null });
      throw error;
    }
  }
  private upsert(room: RoomRecord) {
    this.records = [
      room,
      ...this.records.filter((item) => item.id !== room.id),
    ];
  }
  create = (input: RoomInput, beforeEnter?: () => void) =>
    this.run(
      "create",
      () => this.service.create(input),
      (room) => {
        beforeEnter?.();
        this.upsert(room);
        return {
          selectedRoomId: room.id,
          activeRoomId: room.id,
          joinedRoomIds: [...this.snapshot.joinedRoomIds, room.id],
        };
      },
    );
  join = (code: string, beforeEnter?: () => void) =>
    this.run(
      "join",
      () => this.service.join(code),
      (room) => {
        beforeEnter?.();
        this.upsert(room);
        return {
          selectedRoomId: room.id,
          activeRoomId: room.id,
          joinedRoomIds: [...this.snapshot.joinedRoomIds, room.id],
        };
      },
    );
  focus = (id: string) =>
    this.run(
      "focus",
      async () => {
        if (!this.snapshot.joinedRoomIds.includes(id))
          throw new RoomError("NOT_ALLOWED", "Entre nesta sala primeiro.");
        await this.service.focus?.(id);
      },
      () => ({ activeRoomId: id, selectedRoomId: id }),
    );
  update = (id: string, input: RoomInput) =>
    this.run(
      "update",
      () => this.service.update(id, input),
      (room) => {
        this.records = this.records.map((item) =>
          item.id === id ? room : item,
        );
        return {};
      },
    );
  leave = (roomId = this.snapshot.activeRoomId) =>
    this.run(
      "leave",
      async () => {
        if (roomId) await this.service.leave(roomId);
      },
      () => {
        const joinedRoomIds = this.snapshot.joinedRoomIds.filter(
          (id) => id !== roomId,
        );
        return {
          joinedRoomIds,
          activeRoomId:
            this.snapshot.activeRoomId === roomId
              ? (joinedRoomIds.at(-1) ?? null)
              : this.snapshot.activeRoomId,
        };
      },
    );
  remove = (id: string) =>
    this.run(
      "delete",
      () => this.service.remove(id),
      () => {
        this.records = this.records.filter((room) => room.id !== id);
        const joinedRoomIds = this.snapshot.joinedRoomIds.filter(
          (roomId) => roomId !== id,
        );
        return {
          joinedRoomIds,
          activeRoomId:
            this.snapshot.activeRoomId === id
              ? (joinedRoomIds.at(-1) ?? null)
              : this.snapshot.activeRoomId,
          selectedRoomId:
            this.snapshot.selectedRoomId === id
              ? (this.records[0]?.id ?? null)
              : this.snapshot.selectedRoomId,
        };
      },
    );
}
