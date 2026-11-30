import { Peer, SerializationType, type DataConnection, type PeerOptions } from 'peerjs';
import type { DirectBridge, DirectInternetInfo } from './direct-client';
import { normalizeRoomCode, RoomError } from './rooms';

export const STUN_ONLY_ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

type GatewayBridge = Required<Pick<DirectBridge, 'internetInfo' | 'connectInternet' | 'resumeLocalRoom' | 'resumeExistingRoom'>> & Pick<DirectBridge,'disconnectInvite'>;
type Metadata = { v: 1; kind: 'room' | 'identity'; code?: string; roomId?: string };
type Socket = Pick<WebSocket, 'addEventListener' | 'bufferedAmount' | 'close' | 'readyState' | 'send'>;
export type InternetGatewayOptions = {
  createPeer?: (id: string, options: PeerOptions) => Peer;
  createSocket?: (url: string) => Socket;
};

const maxStreams = 64;
const maxFrame = 128 * 1024;
const maxChunk = 32 * 1024;
const maxBuffered = 2 * 1024 * 1024;
const maxPendingChunks = 256;
const frameHeadroom = 128;
const timeoutMs = 9_000;
const roomCodePattern = /^[A-HJ-NP-Z2-9]{8}$/;
const streamIdPattern = /^[a-f0-9]{32}$/;
const identityPattern = /^[a-f0-9]{64}$/;
const identityId = (fingerprint: string) => `oleaf-v1-node-${fingerprint}`;
const roomPeerId = (code: string) => `oleaf-v1-room-${code}`;

type Stream = {
  id: string;
  connection: DataConnection;
  outgoing: boolean;
  accepted: boolean;
  ready: boolean;
  timer: ReturnType<typeof setTimeout>;
  pending: Uint8Array[];
  pendingBytes: number;
};

class RegistrationError extends RoomError {
  constructor(readonly reason: string) {
    super('DIRECT_CONNECTION', reason === 'unavailable-id'
      ? 'Outro participante já está usando este identificador de conexão.'
      : 'Não foi possível conectar ao serviço de encontro. Tente novamente em instantes.');
  }
}

type Registration = {
  id: string;
  roomId?: string;
  code?: string;
  peer?: Peer;
  registered: boolean;
  opened?: boolean;
  retryAt: number;
  failures: number;
  claiming?: boolean;
  claimUntil?: number;
  pending?: Promise<Peer>;
  finish?: (error?: RegistrationError) => void;
  error?: RegistrationError;
};

function validateMetadata(value: unknown): Metadata | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const fields = value as Record<string, unknown>;
  if (!Object.keys(fields).every(key => ['v', 'kind', 'code', 'roomId'].includes(key)) || fields.v !== 1) return;
  if (fields.roomId !== undefined && (typeof fields.roomId !== 'string' || fields.roomId.length < 1 || fields.roomId.length > 64)) return;
  if (fields.kind === 'room' && typeof fields.code === 'string' && roomCodePattern.test(fields.code)) return fields as Metadata;
  if (fields.kind === 'identity' && fields.code === undefined) return fields as Metadata;
}

function decodeBytes(data: unknown) {
  if (typeof data !== 'string' || !data.length || data.length > Math.ceil(maxChunk / 3) * 4) return;
  try {
    const bytes = atob(data);
    if (bytes.length <= maxChunk && btoa(bytes) === data) return Uint8Array.from(bytes, byte => byte.charCodeAt(0));
  } catch { /* Invalid base64. */ }
}

function peerUnavailable(error: unknown) {
  return !!error && typeof error === 'object' && (
    ('code' in error && (error.code === 'peer-unavailable' || error.code === 'PEER_UNAVAILABLE')) ||
    ('message' in error && typeof error.message === 'string' && error.message.includes('[peer-unavailable]'))
  );
}

/** Chromium forwards encrypted native TLS bytes through reliable WebRTC data channels. */
export class InternetGateway {
  private closed = false;
  private interval?: ReturnType<typeof setInterval>;
  private refreshing?: Promise<DirectInternetInfo>;
  private socket?: Socket;
  private disconnectSocket?: () => void;
  private socketReady = false;
  private openingSocket?: Promise<void>;
  private streams = new Map<string, Stream>();
  private pendingBytes = 0;
  private pendingChunks = 0;
  private identity?: Registration;
  private rooms = new Map<string, Registration>();
  private resumes = new Map<string, ReturnType<GatewayBridge['connectInternet']>>();

  constructor(private bridge: GatewayBridge, private options: InternetGatewayOptions = {}) {}

  start() {
    if (this.closed || this.interval) return;
    const poll = () => { void this.ensureOnline().catch(() => {}); };
    this.interval = setInterval(poll, 4_000);
    poll();
  }

  private refresh() {
    if (!this.refreshing) {
      this.refreshing = this.bridge.internetInfo().then(info => {
        if (this.closed) throw new RegistrationError('closed');
        if (!identityPattern.test(info.fingerprint)) throw new RegistrationError('protocol');
        return info;
      }).finally(() => { this.refreshing = undefined; });
    }
    return this.refreshing;
  }

  async ensureOnline() {
    if (this.closed) throw new RegistrationError('closed');
    this.start();
    const info = await this.refresh();
    await this.authenticate(info);
    if (this.closed) throw new RegistrationError('closed');
    if (!this.identity) this.identity = this.registration(identityId(info.fingerprint));
    if (this.identity.id !== identityId(info.fingerprint)) throw new RegistrationError('protocol');
    const identity = this.register(this.identity);
    const serving = new Set(info.rooms.filter(room => room.serving || room.eligible === true).map(room => room.roomId));
    for (const [id, slot] of this.rooms) {
      if (serving.has(id) || slot.claiming) continue;
      const room = info.rooms.find(room => room.roomId === id);
      if (!room || room.eligible === false || (slot.claimUntil ?? 0) <= Date.now()) this.dropRoom(id);
    }
    for (const room of info.rooms) {
      if ((room.serving || room.eligible === true) && roomCodePattern.test(room.code)) {
        const slot = this.roomRegistration(room.roomId, room.code);
        slot.claimUntil = undefined;
        void this.register(slot).catch(() => {});
      }
    }
    await identity;
  }

  async connectInvite(code: string) {
    await this.ensureOnline();
    return this.bridge.connectInternet({ code: normalizeRoomCode(code) });
  }

  async publishRoom(roomId: string, code: string) {
    await this.ensureOnline();
    const info = await this.refresh();
    if (!info.rooms.some(room => room.roomId === roomId && room.code === code && (room.serving || room.eligible === true))) {
      await this.verifyPublishedRoom(roomId,code);
      return;
    }
    const slot=this.roomRegistration(roomId,code);
    if(slot.error?.reason==='unavailable-id')slot.retryAt=0;
    try {
      await this.register(slot);
    } catch (error) {
      if (!(error instanceof RegistrationError && error.reason === 'unavailable-id')) throw error;
      await this.verifyPublishedRoom(roomId,code);
    }
  }

  private async verifyPublishedRoom(roomId:string,code:string){
    const route=await this.bridge.connectInternet({roomId,code});
    try{
      if(route.roomId!==roomId||route.code!==code)throw new RoomError('PROTOCOL','O encontro respondeu com outra sala.');
    }finally{
      await this.bridge.disconnectInvite?.(route.config.accessKey);
    }
  }

  resumeSavedRoom(roomId: string, code: string) {
    const pending = this.resumes.get(roomId);
    if (pending) return pending;
    const task = this.resume(roomId, normalizeRoomCode(code)).finally(() => this.resumes.delete(roomId));
    this.resumes.set(roomId, task);
    return task;
  }

  private async resume(roomId: string, code: string) {
    if (this.closed) throw new RegistrationError('closed');
    this.start();
    const eligible = (info:DirectInternetInfo) => info.rooms.some(room => room.roomId === roomId && room.code === code && (room.serving || room.eligible === true));
    let existing:Awaited<ReturnType<GatewayBridge['resumeExistingRoom']>>=null;
    let strictFailure:unknown;
    try {
      existing=await this.bridge.resumeExistingRoom(roomId);
    } catch (error) {
      if(this.closed)throw error;
      strictFailure=error;
    }
    if(existing){
      const slot=this.rooms.get(roomId);
      if(slot)void this.refresh().then(info=>{if(this.rooms.get(roomId)===slot&&!eligible(info))this.dropRoom(roomId);}).catch(()=>{});
      const fingerprint=existing.config.profileScope?.split('.')[2];
      const contested=fingerprint && this.identity?.id===identityId(fingerprint) && slot?.error?.reason==='unavailable-id';
      if(!this.closed&&!contested)return existing;
      // The public holder can know an active successor missing from our saved contacts.
      await this.bridge.disconnectInvite?.(existing.config.accessKey);
      if(this.closed)throw new RegistrationError('closed');
    }
    await this.ensureOnline();
    const registered=this.rooms.get(roomId);
    if(!strictFailure && registered?.registered && registered.code===code && registered.peer?.open && !registered.peer.disconnected){
      return this.bridge.resumeLocalRoom(roomId);
    }
    try {
      return await this.bridge.connectInternet({ roomId, code });
    } catch (error) {
      if (this.closed || !peerUnavailable(error)) throw error;
      if (strictFailure) throw strictFailure;
    }

    if (!eligible(await this.refresh())) {
      this.dropRoom(roomId);
      const route=await this.bridge.resumeExistingRoom(roomId);
      if(route)return route;
      if(!eligible(await this.refresh()))throw new RoomError('UNAVAILABLE','O coordenador da sala ainda não está disponível.');
    }
    const slot = this.roomRegistration(roomId, code);
    // A fresh authenticated discovery just proved the public claim absent.
    if(slot.error?.reason === 'unavailable-id')slot.retryAt=0;
    slot.claiming = true;
    try {
      await this.register(slot);
      if (this.closed) throw new RegistrationError('closed');
      const result = await this.bridge.resumeLocalRoom(roomId);
      slot.claimUntil = Date.now() + 20_000;
      return result;
    } catch (error) {
      this.dropRoom(roomId);
      if (!(error instanceof RegistrationError && error.reason === 'unavailable-id')) throw error;
      return this.bridge.connectInternet({ roomId, code });
    } finally {
      slot.claiming = false;
    }
  }

  private registration(id: string): Registration {
    return { id, registered: false, retryAt: 0, failures: 0 };
  }

  private roomRegistration(roomId: string, code: string) {
    const prior = this.rooms.get(roomId);
    if (prior?.code === code) return prior;
    if (prior) this.dropRoom(roomId);
    const slot = { ...this.registration(roomPeerId(code)), roomId, code };
    this.rooms.set(roomId, slot);
    return slot;
  }

  private register(slot: Registration): Promise<Peer> {
    if (this.closed) return Promise.reject(new RegistrationError('closed'));
    if (slot.registered && slot.peer?.open && !slot.peer.disconnected) return Promise.resolve(slot.peer);
    if (slot.pending) return slot.pending;
    if (slot.retryAt > Date.now()) return Promise.reject(slot.error);

    // Defer activation until the slot owns the promise, including synchronous adapter failures.
    slot.pending = Promise.resolve().then(() => new Promise<Peer>((resolve, reject) => {
      if (this.closed || (slot.roomId && this.rooms.get(slot.roomId) !== slot)) {
        reject(new RegistrationError('closed'));
        return;
      }
      const timer = setTimeout(() => {
        this.registrationFailed(slot, 'timeout');
        if (!slot.opened) slot.peer?.destroy();
        else if (!slot.peer?.disconnected) slot.peer?.disconnect();
      }, timeoutMs);
      slot.finish = (error) => {
        clearTimeout(timer);
        slot.finish = undefined;
        if (error) reject(error);
        else resolve(slot.peer!);
      };
      try {
        if (!slot.peer || slot.peer.destroyed) this.createPeer(slot);
        else if (slot.peer.disconnected) slot.peer.reconnect();
      } catch {
        this.registrationFailed(slot, 'network');
      }
    })).finally(() => { slot.pending = undefined; });
    return slot.pending;
  }

  private createPeer(slot: Registration) {
    const makePeer = this.options.createPeer ?? ((id, options) => new Peer(id, options));
    const peer = makePeer(slot.id, {
      host: '0.peerjs.com', port: 443, secure: true, config: { iceServers: STUN_ONLY_ICE_SERVERS },
    });
    slot.peer = peer;
    peer.on('call', call => call.close());
    const ownsPeer = () => !this.closed && slot.peer === peer;
    peer.on('open', () => {
      if (!ownsPeer()) return;
      slot.registered = true;
      slot.opened = true;
      slot.retryAt = 0;
      slot.failures = 0;
      slot.error = undefined;
      slot.finish?.();
    });
    peer.on('connection', connection => {
      if (ownsPeer()) this.accept(slot, connection);
      else connection.close();
    });
    peer.on('error', error => {
      if (!ownsPeer()) return;
      if (error.type === 'peer-unavailable') {
        for (const stream of this.streams.values()) {
          if (stream.outgoing && !stream.ready && error.message === `Could not connect to peer ${stream.connection.peer}`) {
            this.end(stream, 'peer-unavailable');
          }
        }
      } else if (['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected', 'unavailable-id', 'invalid-id', 'invalid-key', 'ssl-unavailable', 'browser-incompatible'].includes(error.type)) {
        this.registrationFailed(slot, error.type);
      }
    });
    const disconnected = () => {
      if (!ownsPeer()) return;
      if (slot.retryAt <= Date.now()) this.registrationFailed(slot, 'network');
    };
    peer.on('disconnected', disconnected);
    peer.on('close', disconnected);
  }

  private registrationFailed(slot: Registration, type: string) {
    slot.registered = false;
    slot.error = new RegistrationError(type);
    slot.retryAt = Date.now() + Math.min(30_000, 1000 * 2 ** Math.min(slot.failures++, 5));
    slot.finish?.(slot.error);
  }

  private dropRoom(roomId: string) {
    const slot = this.rooms.get(roomId);
    if (!slot) return;
    this.rooms.delete(roomId);
    const peer = slot.peer;
    slot.peer = undefined;
    slot.finish?.(new RegistrationError('closed'));
    peer?.destroy();
  }

  private authenticate(info: DirectInternetInfo) {
    if (this.socketReady) return Promise.resolve();
    if (this.openingSocket) return this.openingSocket;
    const url = new URL(info.url);
    if (url.protocol !== 'ws:' || url.hostname !== '127.0.0.1' || url.pathname !== '/peer-tunnel' || url.username || url.password || url.search || url.hash) {
      return Promise.reject(new RegistrationError('protocol'));
    }

    this.openingSocket = new Promise<void>((resolve, reject) => {
      const socket = (this.options.createSocket ?? (value => new WebSocket(value)))(url.href);
      this.socket = socket;
      const fail = () => {
        if (this.socket !== socket) return;
        clearTimeout(timer);
        this.socket = undefined;
        this.disconnectSocket = undefined;
        this.socketReady = false;
        for (const stream of this.streams.values()) this.end(stream);
        reject(new RegistrationError('network'));
        socket.close();
      };
      this.disconnectSocket = fail;
      const timer = setTimeout(fail, timeoutMs);
      socket.addEventListener('open', () => {
        if (this.socket === socket) socket.send(JSON.stringify({ op: 'hello', key: info.key }));
      });
      socket.addEventListener('message', event => {
        if (this.closed || this.socket !== socket || !(event instanceof MessageEvent)) return;
        if (typeof event.data !== 'string' || event.data.length > maxFrame) { fail(); return; }
        let frame: unknown;
        try { frame = JSON.parse(event.data); } catch { fail(); return; }
        if (!frame || typeof frame !== 'object' || Array.isArray(frame)) { fail(); return; }
        const fields = frame as Record<string, unknown>;
        if (!this.socketReady) {
          if (fields.op !== 'welcome') { fail(); return; }
          clearTimeout(timer);
          this.socketReady = true;
          resolve();
        } else this.receiveFrame(fields);
      });
      socket.addEventListener('error', fail);
      socket.addEventListener('close', fail);
    }).finally(() => { this.openingSocket = undefined; });
    return this.openingSocket;
  }

  private send(frame: Record<string, unknown>) {
    const socket = this.socket;
    if (!this.socketReady || !socket || socket.readyState !== 1) return false;
    const data = JSON.stringify(frame);
    if (this.bufferedBytes() + data.length > maxBuffered) return false;
    try { socket.send(data); return true; } catch { socket.close(); return false; }
  }

  private bufferedBytes() {
    let bytes = this.pendingBytes + (this.socket?.bufferedAmount ?? 0);
    for (const stream of this.streams.values()) bytes += stream.connection.dataChannel?.bufferedAmount ?? 0;
    return bytes;
  }

  private rejectStream(id: string, reason: string) {
    if (!this.send({ op: 'end', id, reason })) this.socket?.close();
  }

  private receiveFrame(frame: Record<string, unknown>) {
    if (typeof frame.id !== 'string' || !streamIdPattern.test(frame.id)) return;
    const id = frame.id;
    if (frame.op === 'dial') { this.dial(id, frame); return; }
    const stream = this.streams.get(id);
    if (!stream) return;
    if (frame.op === 'end') { this.end(stream); return; }
    if (frame.op === 'ready' && stream.accepted && !stream.outgoing && !stream.ready) {
      this.ready(stream);
      for (const chunk of this.takePending(stream)) {
        if (!this.sendBytes(stream, chunk)) break;
      }
      return;
    }
    if (frame.op !== 'data' || !stream.ready) { this.end(stream, 'protocol'); return; }
    const bytes = decodeBytes(frame.data);
    if (!bytes?.length) { this.end(stream, 'protocol'); return; }
    if (this.bufferedBytes() + bytes.length + frameHeadroom > maxBuffered) { this.end(stream, 'limit'); return; }
    try {
      const sent = stream.connection.send(bytes);
      if (sent) void sent.catch(() => this.end(stream, 'network'));
    } catch { this.end(stream, 'network'); }
  }

  private dial(id: string, frame: Record<string, unknown>) {
    if (this.streams.has(id)) return;
    const metadata = validateMetadata(frame.metadata), target = frame.peerId;
    if (!metadata || typeof target !== 'string' || (metadata.kind === 'room'
      ? target !== roomPeerId(metadata.code!)
      : !/^oleaf-v1-node-[a-f0-9]{64}$/.test(target))) {
      this.rejectStream(id, 'protocol');
      return;
    }
    if (this.streams.size >= maxStreams) { this.rejectStream(id, 'limit'); return; }
    const source = this.identity?.peer;
    if (!source?.open || source.disconnected) { this.rejectStream(id, 'network'); return; }
    try {
      const connection = source.connect(target, { metadata, serialization: SerializationType.None, reliable: true });
      if (!connection) { this.rejectStream(id, 'network'); return; }
      this.track(id, connection);
    } catch { this.rejectStream(id, 'network'); }
  }

  private accept(slot: Registration, connection: DataConnection) {
    const metadata = validateMetadata(connection.metadata);
    if (!this.socketReady || this.streams.size >= maxStreams || !metadata || connection.serialization !== SerializationType.None || !connection.reliable
      || (slot.code
        ? metadata.kind !== 'room' || metadata.code !== slot.code || (metadata.roomId !== undefined && metadata.roomId !== slot.roomId)
        : metadata.kind !== 'identity')) {
      connection.close();
      return;
    }
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    if (this.streams.has(id)) { connection.close(); return; }
    this.track(id, connection, metadata);
  }

  private track(id: string, connection: DataConnection, metadata?: Metadata) {
    const stream: Stream = {
      id, connection, outgoing: !metadata, accepted: false, ready: false,
      timer: setTimeout(() => this.end(stream, 'timeout'), timeoutMs), pending: [], pendingBytes: 0,
    };
    this.streams.set(id, stream);
    const opened = () => {
      if (this.streams.get(id) !== stream || stream.accepted) return;
      stream.accepted = true;
      if (!metadata) this.ready(stream);
      if (!this.send(metadata ? { op: 'accept', id, metadata } : { op: 'ready', id })) this.end(stream, 'limit');
    };
    connection.on('open', opened);
    connection.on('data', data => {
      if (this.streams.get(id) !== stream) return;
      const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data instanceof Uint8Array ? data : undefined;
      if (!bytes?.length || bytes.length > maxChunk || !stream.accepted) { this.end(stream, 'protocol'); return; }
      if (stream.ready) this.sendBytes(stream, bytes);
      else {
        if (this.pendingChunks >= maxPendingChunks || this.bufferedBytes() + bytes.length + frameHeadroom > maxBuffered) {
          this.end(stream, 'limit');
          return;
        }
        stream.pending.push(bytes.slice());
        stream.pendingBytes += bytes.length;
        this.pendingBytes += bytes.length;
        this.pendingChunks++;
      }
    });
    connection.on('error', () => this.end(stream, 'network'));
    connection.on('close', () => this.end(stream, 'closed'));
    if (connection.open) opened();
  }

  private ready(stream: Stream) {
    clearTimeout(stream.timer);
    stream.ready = true;
  }

  private sendBytes(stream: Stream, bytes: Uint8Array) {
    const data = btoa(String.fromCharCode(...bytes));
    if (this.send({ op: 'data', id: stream.id, data })) return true;
    this.end(stream, 'limit');
    return false;
  }

  private takePending(stream: Stream) {
    const chunks = stream.pending;
    this.pendingChunks -= chunks.length;
    this.pendingBytes -= stream.pendingBytes;
    stream.pending = [];
    stream.pendingBytes = 0;
    return chunks;
  }

  private end(stream: Stream, reason?: string) {
    if (this.streams.get(stream.id) !== stream) return;
    this.streams.delete(stream.id);
    clearTimeout(stream.timer);
    this.takePending(stream);
    stream.connection.close();
    if (reason && (stream.accepted || stream.outgoing)) this.rejectStream(stream.id, reason);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.interval);
    this.disconnectSocket?.();
    for (const stream of this.streams.values()) this.end(stream);
    for (const roomId of this.rooms.keys()) this.dropRoom(roomId);
    this.identity?.finish?.(new RegistrationError('closed'));
    this.identity?.peer?.destroy();
  }
}
