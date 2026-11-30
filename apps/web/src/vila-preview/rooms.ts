import {normalizeFraming,type ImageFraming} from "./room-image-crop";
export type Person = {
  id?: string;
  name: string;
  initials: string;
  color: string;
  sharing?: boolean;
  sourceName?: string;
  streamId?: string;
  cameraSharing?: boolean;
  cameraStreamId?: string;
  avatarId?: string;
  avatarUrl?: string;
  connectionId?: string;
};
export type RoomKind = "screen" | "cinema" | "focus";
export type RoomVisualData = {
  color?: string;
  icon?: RoomKind;
  image?: string | null;
  banner?: string | null;
  imageId?: string;
  bannerId?: string;
  bannerFraming?: ImageFraming;
};
export function readRoomVisualData(value: unknown): RoomVisualData {
  if (!value || typeof value !== "object") return {};
  const v = value as RoomVisualData, result: RoomVisualData = {};
  if (typeof v.color === "string" && /^#[a-f\d]{6}$/i.test(v.color)) result.color = v.color.toUpperCase();
  if (["screen", "cinema", "focus"].includes(v.icon ?? "")) result.icon = v.icon;
  for (const key of ["image", "banner"] as const) {
    const data = v[key];
    if(data === null) result[key] = null;
    if (typeof data === "string" && data.length <= (key === "image" ? 44000 : 524328) && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)) result[key] = data;
    const id = v[key + "Id" as "imageId" | "bannerId"];
    if (typeof id === "string" && /^[a-f0-9]{64}$/.test(id)) result[key + "Id" as "imageId" | "bannerId"] = id;
  }
  if(v.bannerFraming&&typeof v.bannerFraming==="object")result.bannerFraming=normalizeFraming(v.bannerFraming);
  return result;
}
export type RoomInput = {
  name: string;
  description: string;
  kind: RoomKind;
  capacity?: number;
  visual?: RoomVisualData;
};
export type RoomRecord = RoomInput & {
  capacity: number;
  id: string;
  code: string;
  ownerId: string;
  createdAt: number;
  updatedAt: number;
  members?: Person[];
  assetError?: string;
  /** Authenticated identity on this room's independent coordinator. */
  selfId?: string;
  connectionError?: string;
  offline?: boolean;
};
export type Room = RoomRecord & {
  label: string;
  people: Person[];
  canManage: boolean;
};
export type RoomSync = {
  rooms: RoomRecord[];
  activeRoomId: string | null;
  joinedRoomIds: string[];
  error: string;
};
export const localIdentity: Person & { id: string } = {
  id: "local-user",
  name: "Você",
  initials: "VO",
  color: "gold",
};
export const roomKinds: {
  value: RoomKind;
  label: string;
  description: string;
}[] = [
  {
    value: "screen",
    label: "Compartilhar tela",
    description: "Compartilhar & acompanhar",
  },
  { value: "cinema", label: "Cinema", description: "Assistir em companhia" },
  { value: "focus", label: "Trabalho", description: "Criar & colaborar" },
];
export class RoomError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly redirectInvitation?:string,
  ) {
    super(message);
    this.name = "RoomError";
  }
}
export function roomErrorMessage(error: unknown) {
  return error instanceof RoomError
    ? error.message
    : "Não foi possível concluir. Tente novamente.";
}
export function validateRoomInput(
  input: RoomInput,
): RoomInput & { capacity: number } {
  const name =
    typeof input.name === "string"
      ? input.name.normalize("NFC").trim().replace(/\s+/g, " ")
      : "";
  if (name.length < 3 || name.length > 40)
    throw new RoomError(
      "INVALID_NAME",
      "Use entre 3 e 40 caracteres para o nome.",
    );
  const description =
    typeof input.description === "string" ? input.description.trim() : "";
  if (description.length > 160)
    throw new RoomError(
      "INVALID_DESCRIPTION",
      "Use até 160 caracteres na descrição.",
    );
  if (!roomKinds.some((kind) => kind.value === input.kind))
    throw new RoomError("INVALID_KIND", "Escolha um tipo de sala.");
  if (
    input.capacity !== undefined &&
    input.capacity !== 32 &&
    (!Number.isInteger(input.capacity) ||
      input.capacity < 2 ||
      input.capacity > 6)
  )
    throw new RoomError(
      "INVALID_CAPACITY",
      "Escolha uma capacidade entre 2 e 6 pessoas.",
    );
  return {
    name,
    description,
    kind: input.kind,
    capacity: input.capacity ?? 32,
    ...(input.visual !== undefined ? { visual: readRoomVisualData(input.visual) } : {}),
  };
}
export function normalizeRoomCode(value: string) {
  const code = value.trim().replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code))
    throw new RoomError(
      "INVALID_CODE",
      "Confira o código: são 8 letras ou números.",
    );
  return code;
}
export const formatRoomCode = (code: string) =>
  `${code.slice(0, 4)}-${code.slice(4)}`;
export function randomRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return [...crypto.getRandomValues(new Uint8Array(8))]
    .map((value) => alphabet[value % alphabet.length])
    .join("");
}
// A remote adapter can implement this contract without changing the views.
// create/join enter the requested room; leave/remove end membership on the backend.
export interface RoomService {
  watch?(listener: (snapshot: RoomSync) => void): () => void;
  list(): Promise<RoomRecord[]>;
  create(input: RoomInput): Promise<RoomRecord>;
  lookup(code: string): Promise<RoomRecord>;
  join(code: string): Promise<RoomRecord>;
  leave(roomId: string): Promise<void>;
  focus?(roomId: string): Promise<void>;
  update(id: string, input: RoomInput): Promise<RoomRecord>;
  remove(id: string): Promise<void>;
}
