import {
  localIdentity,
  normalizeRoomCode,
  randomRoomCode,
  RoomError,
  validateRoomInput,
  type RoomInput,
  type RoomRecord,
  type RoomService,
} from "./rooms";
type RoomStorage = Pick<Storage, "getItem" | "setItem">;
type Options = {
  storage: RoomStorage;
  id?: () => string;
  code?: () => string;
  now?: () => number;
  memberId?: string;
};
const key = "vila.connections.rooms.v1";

export class LocalRoomService implements RoomService {
  private id: () => string;
  private code: () => string;
  private now: () => number;
  private memberId: string;
  constructor(private readonly options: Options) {
    this.id = options.id ?? (() => crypto.randomUUID());
    this.code = options.code ?? randomRoomCode;
    this.now = options.now ?? Date.now;
    this.memberId = options.memberId ?? localIdentity.id;
  }
  private read(): RoomRecord[] {
    let raw: string | null;
    try {
      raw = this.options.storage.getItem(key);
    } catch {
      throw new RoomError(
        "STORAGE_UNAVAILABLE",
        "Não foi possível acessar suas salas salvas. Tente novamente.",
      );
    }
    if (!raw) return [];
    try {
      const value = JSON.parse(raw);
      if (value?.version !== 1 || !Array.isArray(value.rooms))
        throw new Error("schema");
      const ids = new Set<string>(),
        codes = new Set<string>();
      return value.rooms.map((room: RoomRecord) => {
        if (
          !room ||
          typeof room.id !== "string" ||
          !room.id ||
          typeof room.ownerId !== "string" ||
          !room.ownerId ||
          typeof room.code !== "string" ||
          !Number.isFinite(room.createdAt) ||
          !Number.isFinite(room.updatedAt)
        )
          throw new Error("record");
        const code = normalizeRoomCode(room.code);
        if (ids.has(room.id) || codes.has(code)) throw new Error("duplicate");
        ids.add(room.id);
        codes.add(code);
        return {
          ...validateRoomInput(room),
          id: room.id,
          code,
          ownerId: room.ownerId,
          createdAt: room.createdAt,
          updatedAt: room.updatedAt,
        };
      });
    } catch {
      throw new RoomError(
        "STORAGE_CORRUPT",
        "Não foi possível ler suas salas salvas. Os dados foram preservados; tente carregar novamente.",
      );
    }
  }
  private write(rooms: RoomRecord[]) {
    try {
      this.options.storage.setItem(key, JSON.stringify({ version: 1, rooms }));
    } catch {
      throw new RoomError(
        "SAVE_FAILED",
        "Não foi possível salvar a sala neste dispositivo. Tente novamente.",
      );
    }
  }
  private assertUnique(rooms: RoomRecord[], name: string, except?: string) {
    if (
      rooms.some(
        (room) =>
          room.id !== except &&
          room.name.toLocaleLowerCase("pt-BR") ===
            name.toLocaleLowerCase("pt-BR"),
      )
    )
      throw new RoomError(
        "DUPLICATE_NAME",
        "Já existe uma sala com esse nome.",
      );
  }
  async list() {
    return this.read().sort((a, b) => b.createdAt - a.createdAt);
  }
  async create(input: RoomInput) {
    const fields = validateRoomInput(input),
      rooms = this.read();
    this.assertUnique(rooms, fields.name);
    for (let attempt = 0; attempt < 24; attempt++) {
      const id = this.id(),
        code = normalizeRoomCode(this.code());
      if (rooms.some((room) => room.id === id || room.code === code)) continue;
      const now = this.now();
      const room = {
        ...fields,
        id,
        code,
        ownerId: this.memberId,
        createdAt: now,
        updatedAt: now,
      };
      this.write([...rooms, room]);
      return room;
    }
    throw new RoomError(
      "CODE_UNAVAILABLE",
      "Não foi possível gerar um código único. Tente novamente.",
    );
  }
  async lookup(value: string) {
    const code = normalizeRoomCode(value);
    const room = this.read().find((room) => room.code === code);
    if (!room)
      throw new RoomError(
        "NOT_FOUND",
        "Não encontramos uma sala com esse código.",
      );
    return room;
  }
  async join(code: string) {
    return this.lookup(code);
  }
  async leave(_roomId: string) {
    /* Local presence belongs to RoomController, not persisted room metadata. */
  }
  async update(id: string, input: RoomInput) {
    const rooms = this.read();
    const existing = rooms.find((room) => room.id === id);
    if (!existing)
      throw new RoomError("NOT_FOUND", "Esta sala não está mais disponível.");
    if (existing.ownerId !== this.memberId)
      throw new RoomError(
        "NOT_ALLOWED",
        "Somente quem criou a sala pode alterá-la.",
      );
    const fields = validateRoomInput({
      ...input,
      capacity: input.capacity ?? existing.capacity,
    });
    this.assertUnique(rooms, fields.name, id);
    const room = { ...existing, ...fields, updatedAt: this.now() };
    this.write(rooms.map((item) => (item.id === id ? room : item)));
    return room;
  }
  async remove(id: string) {
    const rooms = this.read(),
      existing = rooms.find((room) => room.id === id);
    if (!existing)
      throw new RoomError("NOT_FOUND", "Esta sala não está mais disponível.");
    if (existing.ownerId !== this.memberId)
      throw new RoomError(
        "NOT_ALLOWED",
        "Somente quem criou a sala pode excluí-la.",
      );
    this.write(rooms.filter((room) => room.id !== id));
  }
}
