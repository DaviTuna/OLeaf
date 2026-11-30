import { validateIceServers } from "../services/rtc/ice";
import {readSuccession,type SuccessionState} from './succession';
import {
  RoomError,
  normalizeRoomCode,
  validateRoomInput,
  type Person,
  type RoomRecord,
} from "./rooms";

export type PilotConfig = { signalUrl: string; accessKey: string; localOnly?:boolean; profileScope?:string; direct?:boolean };
export type PilotClientPort = Pick<PilotClient, 'config'|'identity'|'supportsRoomVisuals'|'getSnapshot'|'subscribe'|'onSignal'|'readRoom'|'connect'|'request'|'setName'|'setAvatar'|'focusRoom'|'reconnect'|'close'|'retryRoomAssets'> & Partial<Pick<PilotClient,'onSuccession'|'getSessionProof'|'resumeSession'>>;
export type Signal = {
  roomId: string;
  from: string;
  connectionId?: string;
  kind: "offer" | "answer" | "ice";
  payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
};
export type PilotSnapshot = {
  status:
    | "idle"
    | "connecting"
    | "connected"
    | "reconnecting"
    | "error"
    | "closed";
  rooms: RoomRecord[];
  activeRoomId: string | null;
  joinedRoomIds: string[];
  revision: number;
  error: string;
  iceServers: RTCIceServer[];
  name: string;
  avatarUrl?: string;
  terminalRoomClosure?:boolean;
};
type StoragePort = Pick<Storage, "getItem" | "setItem">;
type Options = { storage?: StoragePort; socket?: (url: string) => WebSocket };
type Pending = {
  resolve(value: unknown): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
};
export function validateAvatarUrl(value: string | null): string | null {
  if (value === null) return null;
  const match =
    typeof value === "string" &&
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || value.length > 44000)
    throw new RoomError(
      "INVALID_AVATAR",
      "Use uma foto PNG, JPEG ou WebP de até 32 KB.",
    );
  const decoded = atob(match[2]!);
  const signature =
    match[1] === "png"
      ? decoded.startsWith("\x89PNG\r\n\x1a\n")
      : match[1] === "jpeg"
        ? decoded.startsWith("\xff\xd8\xff")
        : decoded.startsWith("RIFF") && decoded.slice(8, 12) === "WEBP";
  if (
    !decoded.length ||
    decoded.length > 32768 ||
    btoa(decoded) !== match[2] ||
    !signature
  )
    throw new RoomError(
      "INVALID_AVATAR",
      "Use uma foto PNG, JPEG ou WebP de até 32 KB.",
    );
  return value;
}
export function validatePilotConfig(value: PilotConfig): PilotConfig {
  const url = new URL(value.signalUrl);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/signal" ||
    !(
      url.protocol === "wss:" ||
      (url.protocol === "ws:" &&
        ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
    )
  )
    throw new Error("Use uma conexão segura com o servidor de salas.");
  if (
    typeof value.accessKey !== "string" ||
    value.accessKey.length < 32 ||
    value.accessKey.length > 256
  )
    throw new Error("Configuração de acesso ao servidor inválida.");
  if(value.profileScope!==undefined&&(typeof value.profileScope!=='string'||value.profileScope.length>2048))throw new Error("Perfil de conexão inválido.");
  return { signalUrl: url.href, accessKey: value.accessKey,...(value.direct===true?{direct:true}:{}),...(value.localOnly===true?{localOnly:true}: {}),...(value.profileScope?{profileScope:value.profileScope}:{}) };
}
export function readRemoteRoom(value: unknown): RoomRecord {
  if (!value || typeof value !== "object")
    throw new RoomError("PROTOCOL", "Resposta de sala inválida.");
  const room = value as RoomRecord;
  if (
    typeof room.id !== "string" ||
    typeof room.ownerId !== "string" ||
    !Number.isFinite(room.createdAt) ||
    !Number.isFinite(room.updatedAt) ||
    !Array.isArray(room.members) ||
    room.members.length > 32
  )
    throw new RoomError("PROTOCOL", "Resposta de sala inválida.");
  const members = room.members.map((member) => {
    if (
      typeof member.id !== "string" ||
      typeof member.name !== "string" ||
      member.name.length > 40
    )
      throw new RoomError("PROTOCOL", "Participante inválido.");
    return {
      id: member.id,
      name: member.name,
      initials: member.name.slice(0, 2).toUpperCase(),
      color: "gold",
      sharing: member.sharing === true,
      sourceName:
        typeof member.sourceName === "string"
          ? member.sourceName.slice(0, 160)
          : "",
      streamId:
        typeof member.streamId === "string"
          ? member.streamId.slice(0, 160)
          : "",
      cameraSharing: member.cameraSharing === true,
      cameraStreamId:
        typeof member.cameraStreamId === "string"
          ? member.cameraStreamId.slice(0, 160)
          : "",
      avatarId:
        typeof member.avatarId === "string" &&
        /^[a-f0-9]{64}$/.test(member.avatarId)
          ? member.avatarId
          : undefined,
      connectionId:
        typeof member.connectionId === "string"
          ? member.connectionId.slice(0, 80)
          : "",
    };
  });
  return {
    ...validateRoomInput(room),
    id: room.id,
    ownerId: room.ownerId,
    code: normalizeRoomCode(room.code),
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    members,
  };
}

export class PilotClient {
  supportsRoomVisuals = false;
  readonly config: PilotConfig;
  readonly identity: Person & { id: string } = {
    id: "pending",
    name: "Você",
    initials: "VO",
    color: "gold",
  };
  private state: PilotSnapshot = {
    status: "idle",
    rooms: [],
    activeRoomId: null,
    joinedRoomIds: [],
    revision: -1,
    error: "",
    iceServers: [],
    name: "",
  };
  private avatarCache = new Map<string, string>();
  private roomAssetCache = new Map<string, string>();
  private pendingRoomAssets = new Set<string>();
  private failedRoomAssets = new Set<string>();
  retryRoomAssets = () => {
    this.failedRoomAssets.clear();
    this.publish({rooms:this.state.rooms.map(this.readRoom)});
  };
  private missingAvatars = new Set<string>();
  private ownAvatar: string | null = null;
  private listeners = new Set<() => void>();
  private signalListeners = new Set<(signal: Signal) => void>();
  private successionListeners=new Set<(state:SuccessionState)=>void>();
  private handover=false;
  private roomProofs=new Map<string,string>();
  getSessionProof=(roomId?:string)=>roomId?(this.roomProofs.get(roomId)??''):this.resumeToken;
  resumeSession=(proof:string,handover=true)=>{
    if(this.socket||this.authenticatedOnce||typeof proof!=='string'||proof.length<16||proof.length>64)throw new RoomError('INVALID_SESSION','A retomada precisa de uma sessão privada válida antes de conectar.');
    this.resumeToken=proof;this.handover=handover;
  };
  onSuccession=(listener:(state:SuccessionState)=>void)=>{this.successionListeners.add(listener);return()=>{this.successionListeners.delete(listener);};};
  private socket: WebSocket | null = null;
  private pending = new Map<string, Pending>();
  private connecting: Promise<void> | null = null;
  private rejectConnecting: ((error: Error) => void) | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private openTimeout: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private authenticatedOnce = false;
  private retries = 0;
  private resumeToken = "";
  private storage?: StoragePort;
  private storageKey: string;
  constructor(
    config: PilotConfig,
    private readonly options: Options = {},
  ) {
    this.config = validatePilotConfig(config);
    try {
      this.storage = options.storage ?? globalThis.localStorage;
    } catch {
      /* session remains usable without persistence */
    }
    this.storageKey = `vila.pilot.session.v1:${this.config.profileScope??this.config.signalUrl}`;
    let name = `Pessoa ${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
    try {
      const saved = JSON.parse(
        this.storage?.getItem(this.storageKey) ?? "null",
      );
      if (typeof saved?.token === "string") this.resumeToken = saved.token;
      if (typeof saved?.name === "string") name = saved.name;
      if(saved?.roomProofs&&typeof saved.roomProofs==='object')for(const [id,proof] of Object.entries(saved.roomProofs).slice(0,40)){
        if(id.length<=64&&typeof proof==='string'&&/^[A-Za-z0-9_-]{43}$/.test(proof))this.roomProofs.set(id,proof);
      }
      if (saved?.avatarUrl) this.ownAvatar = validateAvatarUrl(saved.avatarUrl);
    } catch {
      /* malformed private session is discarded */
    }
    // The visible profile belongs to the app; auth tokens belong to a server.
    // Rotating a tunnel/local server must not regenerate a person's name.
    try {
      const profile = JSON.parse(this.storage?.getItem("oleaf.profile.v1") ?? "null");
      if (typeof profile?.name === "string" && profile.name.trim() && profile.name.length <= 40) name = profile.name;
      if (profile && Object.prototype.hasOwnProperty.call(profile,"avatarUrl")) this.ownAvatar = validateAvatarUrl(profile.avatarUrl ?? null);
    } catch { /* keep the compatible session profile */ }
    this.identity.avatarUrl = this.ownAvatar ?? undefined;
    this.state = {
      ...this.state,
      name,
      avatarUrl: this.ownAvatar ?? undefined,
    };
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  onSignal = (listener: (signal: Signal) => void) => {
    this.signalListeners.add(listener);
    return () => {
      this.signalListeners.delete(listener);
    };
  };
  private publish(next: Partial<PilotSnapshot>) {
    this.state = { ...this.state, ...next };
    this.listeners.forEach((listener) => listener());
  }
  private persist() {
    try {
      if (!this.storage) return false;
      if(!this.config.direct||this.config.profileScope==='oleaf.direct.local')
        this.storage?.setItem("oleaf.profile.v1", JSON.stringify({name: this.state.name, avatarUrl: this.ownAvatar}));
      this.storage?.setItem(
        this.storageKey,
        JSON.stringify({
          token: this.resumeToken,
          name: this.state.name,
          avatarUrl: this.ownAvatar,
          roomProofs:Object.fromEntries(this.roomProofs),
        }),
      );
      return true;
    } catch {
      return false;
    }
  }
  private hydrate = (person: Person): Person => {
    const avatarUrl = person.avatarId
      ? this.avatarCache.get(person.avatarId)
      : undefined;
    if (
      person.avatarId &&
      !avatarUrl &&
      this.state.status === "connected" &&
      !this.missingAvatars.has(person.avatarId)
    ) {
      const id = person.avatarId;
      this.missingAvatars.add(id);
      void this.request("avatarAsset", { avatarId: id })
        .catch(() => {})
        .finally(() => this.missingAvatars.delete(id));
    }
    return { ...person, avatarUrl };
  };
  readRoom = (value: unknown): RoomRecord => {
    const room = readRemoteRoom(value);
    const visual = room.visual && {...room.visual};
    if (visual) for (const key of ["image", "banner"] as const) {
      const id = visual[key === "image" ? "imageId" : "bannerId"];
      if (!id) continue;
      const cached = this.roomAssetCache.get(id);
      if (cached) visual[key] = cached;
      else if (this.state.status === "connected" && !this.pendingRoomAssets.has(id) && !this.failedRoomAssets.has(id)) {
        this.pendingRoomAssets.add(id);
        void this.request("roomAsset", {roomId:room.id, assetId:id}).then(data => {
          if (typeof data !== "string" || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length > (key==="banner"?524328:44000)) throw new Error("Invalid room image");
          this.roomAssetCache.set(id,data);
          this.failedRoomAssets.delete(id);
          while (this.roomAssetCache.size > 96 || [...this.roomAssetCache.values()].reduce((sum,value)=>sum+value.length,0)>12*1024*1024) this.roomAssetCache.delete(this.roomAssetCache.keys().next().value!);
          this.publish({rooms:this.state.rooms.map(current => {
            if(!current.visual) return current;
            const next = {...current.visual};
            let changed = false;
            for(const part of ["image","banner"] as const) if(next[part === "image" ? "imageId" : "bannerId"] === id){next[part]=data;changed=true;}
            return changed ? {...current,visual:next,assetError:[next.imageId,next.bannerId].some(asset=>asset&&this.failedRoomAssets.has(asset)) ? "Não foi possível carregar a imagem da sala." : undefined} : current;
          })});
        }).catch(() => {
          this.failedRoomAssets.add(id);
          this.publish({rooms:this.state.rooms.map(current => [current.visual?.imageId,current.visual?.bannerId].includes(id) ? {...current,assetError:"Não foi possível carregar a imagem da sala."} : current)});
        }).finally(()=>this.pendingRoomAssets.delete(id));
      }
    }
    return { ...room, ...(visual ? {visual} : {}), assetError: [visual?.imageId,visual?.bannerId].some(id=>id&&this.failedRoomAssets.has(id)) ? "Não foi possível carregar a imagem da sala." : undefined, members: room.members?.map(this.hydrate) };
  };
  private updateIdentity(person: Person) {
    const hydrated = this.hydrate(person);
    delete this.identity.avatarId;
    delete this.identity.avatarUrl;
    Object.assign(this.identity, hydrated);
  }
  connect = (): Promise<void> => {
    if (this.stopped)
      return Promise.reject(new RoomError("CLOSED", "Conexão encerrada."));
    if (this.state.status === "connected") return Promise.resolve();
    if (this.connecting) return this.connecting;
    if (this.retry) {
      clearTimeout(this.retry);
      this.retry = null;
    }
    this.publish({
      status: this.authenticatedOnce ? "reconnecting" : "connecting",
      error: "",
    });
    const socket =
      this.options.socket?.(this.config.signalUrl) ??
      new WebSocket(this.config.signalUrl);
    this.socket = socket;
    this.connecting = new Promise<void>((resolve, reject) => {
      this.rejectConnecting = reject;
      this.openTimeout = setTimeout(() => socket.close(), 12000);
      socket.addEventListener("open", () => {
        if (this.socket !== socket) return;
        if (this.openTimeout) clearTimeout(this.openTimeout);
        this.openTimeout = null;
        void this.raw("hello", {
          key: this.config.accessKey,
          name: this.state.name,
          avatarUrl: this.ownAvatar ?? undefined,
          resumeToken: this.resumeToken || undefined,
          rejoin: this.authenticatedOnce,
          ...(this.handover?{handover:true}:{}),
        })
          .then((value) => {
            if (this.socket !== socket || this.stopped) return;
            const hello = value as {
              identity: Person & { id: string };
              resumeToken: string;
              iceServers: RTCIceServer[];
              rooms: RoomRecord[];
              activeRoomId: string | null;
              joinedRoomIds?: string[];
              revision: number;
              capabilities?: {roomVisuals?:boolean};
            };
            if (!hello?.identity?.id || typeof hello.resumeToken !== "string")
              throw new RoomError("PROTOCOL", "Resposta de conexão inválida.");
            this.updateIdentity(hello.identity);
            this.supportsRoomVisuals = hello.capabilities?.roomVisuals === true;
            this.ownAvatar = this.identity.avatarUrl ?? this.ownAvatar;
            this.resumeToken = hello.resumeToken;
            this.handover=false;
            this.publish({
              status: "connected",
              terminalRoomClosure:false,
              name: hello.identity.name,
              error: "",
              iceServers: this.config.direct ? [] : validateIceServers(hello.iceServers),
              revision: -1,
            });
            this.applySnapshot(hello);
            this.persist();
            this.authenticatedOnce = true;
            this.retries = 0;
            this.connecting = null;
            this.rejectConnecting = null;
            this.heartbeat = setInterval(() => {
              void this.request("ping", {}).catch(() => {
                this.socket?.close();
              });
            }, 20000);
            resolve();
          })
          .catch((error) => {
            if (error instanceof RoomError && error.code === "UNAUTHORIZED")
              this.stopped = true;
            this.publish({
              status: "error",
              error:
                error instanceof Error
                  ? error.message
                  : "Não foi possível conectar.",
            });
            reject(error);
            socket.close();
          });
      });
      socket.addEventListener("message", (event) =>
        this.receive(socket, event.data),
      );
      socket.addEventListener("error", () => {
        if (this.socket === socket) socket.close();
      });
      socket.addEventListener("close", (event) => {
        if(event.code===1008){this.stopped=true;this.publish({terminalRoomClosure:true,error:'Esta sala ou este convite foi encerrado.'});}
        if (event.code === 4001) {
          this.stopped = true;
          this.publish({
            error:
              "Esta sessão foi aberta em outra janela. Feche a outra janela e tente reconectar.",
          });
        }
        this.disconnected(socket);
      });
    });
    return this.connecting;
  };
  private receive(socket: WebSocket, raw: unknown) {
    // With concurrent memberships a valid 32-room roster can exceed the old single-room frame budget.
    if (
      socket !== this.socket ||
      typeof raw !== "string" ||
      raw.length > 2 * 1024 * 1024
    )
      return;
    try {
      const message = JSON.parse(raw);
      if (typeof message.id === "string") {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pending.delete(message.id);
        if (message.ok === true) pending.resolve(message.result);
        else
          pending.reject(
            new RoomError(
              typeof message.error?.code === "string"
                ? message.error.code
                : "SERVER",
              typeof message.error?.message === "string"
                ? message.error.message.slice(0, 240)
                : "O servidor recusou a operação.",
              typeof message.error?.redirectInvitation==='string'&&message.error.redirectInvitation.startsWith('OLEAF1.')&&message.error.redirectInvitation.length<=4096?message.error.redirectInvitation:undefined,
            ),
          );
      } else if(message.event==='succession'){
        const state=readSuccession(message.data);
        if(state&&this.state.rooms.some(r=>r.id===state.roomId&&(this.state.joinedRoomIds.includes(r.id)||r.ownerId===this.identity.id))){
          if(typeof message.proof==='string'&&/^[A-Za-z0-9_-]{43}$/.test(message.proof)){this.roomProofs.set(state.roomId,message.proof);this.persist();}
          this.successionListeners.forEach(l=>l(state));
        }
      } else if (
        message.event === "avatar" &&
        /^[a-f0-9]{64}$/.test(message.data?.id)
      ) {
        const avatar = validateAvatarUrl(message.data.avatarUrl);
        if (avatar) {
          this.avatarCache.set(message.data.id, avatar);
          if (this.avatarCache.size > 256)
            this.avatarCache.delete(this.avatarCache.keys().next().value!);
        }
        if (this.identity.avatarId === message.data.id)
          this.updateIdentity(this.identity);
        if (
          this.state.rooms.some((room) =>
            room.members?.some(
              (member) =>
                member.avatarId === message.data.id && !member.avatarUrl,
            ),
          )
        )
          this.publish({
            rooms: this.state.rooms.map((room) => ({
              ...room,
              members: room.members?.map(this.hydrate),
            })),
            avatarUrl: this.identity.avatarUrl,
          });
      } else if (message.event === "snapshot") this.applySnapshot(message.data);
      else if (
        message.event === "signal" &&
        this.state.joinedRoomIds.includes(message.data?.roomId) &&
        this.state.rooms.some(
          (room) =>
            room.id === message.data.roomId &&
            room.members?.some((member) => member.id === message.data.from),
        )
      )
        this.signalListeners.forEach((listener) =>
          listener(message.data as Signal),
        );
    } catch {
      this.publish({
        error: "O servidor enviou dados inválidos. Tente reconectar.",
      });
    }
  }
  private applySnapshot(value: {
    rooms: unknown[];
    activeRoomId: string | null;
    joinedRoomIds?: string[];
    revision: number;
  }) {
    if (
      !Array.isArray(value?.rooms) ||
      value.rooms.length > 40 ||
      !Number.isSafeInteger(value.revision) ||
      value.revision < this.state.revision
    )
      return;
    const rooms = value.rooms.map(this.readRoom);
    const joinedRoomIds = [
      ...new Set(
        value.joinedRoomIds ?? (value.activeRoomId ? [value.activeRoomId] : []),
      ),
    ].filter((id) => rooms.some((room) => room.id === id));
    const activeRoomId = joinedRoomIds.includes(value.activeRoomId ?? "")
      ? value.activeRoomId
      : null;
    const self = rooms
      .flatMap((room) => room.members ?? [])
      .find((person) => person.id === this.identity.id);
    if (self) this.updateIdentity(self);
    this.publish({
      rooms,
      activeRoomId,
      joinedRoomIds,
      avatarUrl: this.identity.avatarUrl,
      revision: value.revision,
    });
  }
  private raw(op: string, data: unknown): Promise<unknown> {
    if (!this.socket || this.socket.readyState !== 1)
      return Promise.reject(
        new RoomError("DISCONNECTED", "Sem conexão com o servidor."),
      );
    if (this.pending.size >= 64)
      return Promise.reject(
        new RoomError("BUSY", "Aguarde as operações atuais."),
      );
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(
          new RoomError(
            "TIMEOUT",
            "O servidor não enviou uma resposta. Confira a conexão e tente novamente.",
          ),
        );
      }, 12000);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.socket!.send(JSON.stringify({ id, op, data }));
      } catch {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new RoomError("DISCONNECTED", "Sem conexão com o servidor."));
      }
    });
  }
  request = async (op: string, data: unknown): Promise<unknown> => {
    await this.connect();
    return this.raw(op, data);
  };
  setName = async (name: string) => {
    const person = (await this.request("name", { name })) as Person;
    this.updateIdentity(person);
    this.publish({ name: person.name, avatarUrl: this.identity.avatarUrl });
    if (!this.persist()) throw new RoomError("STORAGE", "Nome atualizado nesta sessão. Não foi possível guardá-lo neste computador.");
  };
  setAvatar = async (dataUrl: string | null): Promise<void> => {
    const avatarUrl = validateAvatarUrl(dataUrl);
    const person = (await this.request("avatar", { avatarUrl })) as Person;
    this.ownAvatar = avatarUrl;
    this.updateIdentity(person);
    this.publish({ avatarUrl: this.identity.avatarUrl });
    this.persist();
  };
  focusRoom = async (roomId: string): Promise<void> => {
    await this.request("focus", { roomId });
  };
  private disconnected(socket: WebSocket) {
    if (this.socket !== socket) return;
    this.socket = null;
    if (this.openTimeout) clearTimeout(this.openTimeout);
    this.openTimeout = null;
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    const error = new RoomError(
      "DISCONNECTED",
      this.config.direct ? (this.config.profileScope==='oleaf.direct.local' ? 'Não foi possível acessar os dados locais. Tentando novamente…' : 'A conexão com o participante caiu. Tentando reconectar…') : "A conexão com o servidor caiu. Tentando reconectar…",
    );
    this.pending.forEach((pending) => {
      clearTimeout(pending.timer);
      pending.reject(error);
    });
    this.pending.clear();
    this.rejectConnecting?.(error);
    this.rejectConnecting = null;
    this.connecting = null;
    this.publish({
      status: this.stopped ? "error" : "reconnecting",
      activeRoomId: null,
      joinedRoomIds: [],
      rooms: this.state.rooms.map((room) => ({ ...room, members: [] })),
      error: this.stopped ? this.state.error : error.message,
    });
    if (!this.stopped && this.retries < 8)
      this.retry = setTimeout(
        () => {
          this.retry = null;
          void this.connect().catch(() => {});
        },
        Math.min(10000, 1000 * 2 ** this.retries++),
      );
    else if (!this.stopped)
      this.publish({
        status: "error",
        error:
          "O servidor continua indisponível. Use Reconectar para tentar novamente.",
      });
  }
  reconnect = () => {
    this.stopped = false;
    this.retries = 0;
    return this.connect();
  };
  close = () => {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    if (this.openTimeout) clearTimeout(this.openTimeout);
    this.openTimeout = null;
    const error = new RoomError("CLOSED", "Conexão encerrada.");
    this.pending.forEach((pending) => {
      clearTimeout(pending.timer);
      pending.reject(error);
    });
    this.pending.clear();
    this.rejectConnecting?.(error);
    this.rejectConnecting = null;
    this.connecting = null;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
    this.publish({ status: "closed", activeRoomId: null, joinedRoomIds: [] });
  };
}
