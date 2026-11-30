import {
  MeshWebRTCTransport,
  type MeshCallTransport,
  type PeerConnectionDiagnostics,
  type TransportEvents,
} from "@risk/rtc";
import type { PilotClientPort, Signal } from "./pilot-client";
import type { RoomRecord } from "./rooms";
import { defaultQuality, senderQuality, type Quality } from "./quality";
export type RemoteShare = {
  peerId: string;
  name: string;
  sourceName: string;
  stream: MediaStream;
  roomId?: string;
  kind?: "screen" | "camera";
  id?: string;
};
export type PeerSnapshot = {
  shares: RemoteShare[];
  peers: { id: string; state: RTCPeerConnectionState; roomId?: string }[];
  error: string;
  stoppedIds?: string[];
  viewers?: Record<string, string[]>;
  errorsByRoom?: Record<string, string>;
  diagnostics: PeerConnectionDiagnostics[];
};
type Factory = (
  id: string,
  ice: RTCIceServer[],
  events: TransportEvents,
) => MeshCallTransport;
type Publication = {
  track: MediaStreamTrack;
  stream: MediaStream;
  kind: "screen" | "camera";
};
type ReceivedStream = {
  peerId: string;
  stream: MediaStream;
  cleanup: () => void;
  createdAt: number;
  arrival: number;
};
type Context = {
  roomId: string;
  localPeerId: string;
  localEpoch: string;
  transport: MeshCallTransport;
  members: Map<string, string>;
  streams: Map<string, ReceivedStream>;
  published: Publication[];
  videoOptions: Map<MediaStreamTrack, string>;
  announced: Map<string, string>;
  states: Map<string, RTCPeerConnectionState>;
  reports: Map<string, Set<string>>;
  videoRequests: Map<string, Map<string, { paused: boolean; retry: boolean }>>;
  pendingStops: Map<string, { sources: Set<string> }>;
  closedControls: Set<string>;
  sent: Map<string, string>;
  missingVideoTimers: Map<string, ReturnType<typeof setTimeout>>;
  peerRecoveryUntil: Map<string, number>;
  generation: number;
  pruneTimer?: ReturnType<typeof setTimeout>;
};
type RoomQueue = {
  roomId: string;
  tail: Promise<void>;
  pendingReconcile?: Promise<void>;
  pendingRetries?: Map<string | undefined, Promise<void>>;
  recoveryTimer?: ReturnType<typeof setTimeout>;
  recoveryAttempts?: number;
};
const MEDIA_RECOVERY_GRACE_MS = 10_000;
const sourceKey = (publisher: string, kind: string, stream: string) => JSON.stringify([publisher, kind, stream]);
function readSourceKeys(values: unknown): Set<string> | undefined {
  if (!Array.isArray(values) || values.length > 64) return;
  const keys = new Set<string>();
  for (const value of values) {
    if (typeof value !== "string" || value.length > 512) return;
    const tuple: unknown = JSON.parse(value);
    if (!Array.isArray(tuple) || tuple.length !== 3) return;
    const [publisher, kind, stream] = tuple;
    if (typeof publisher !== "string" || !publisher || publisher.length > 160 ||
        (kind !== "screen" && kind !== "camera") ||
        typeof stream !== "string" || !stream || stream.length > 256) return;
    keys.add(sourceKey(publisher, kind, stream));
  }
  return keys;
}
export class PeerSession {
  private snapshot: PeerSnapshot = {
    shares: [],
    peers: [],
    error: "",
    diagnostics: [],
  };
  private listeners = new Set<() => void>();
  private contexts = new Map<string, Context>();
  private subscriptions: (() => void)[] = [];
  private disposed = false;
  private queues = new Map<string, RoomQueue>();
  private leaving = new Set<Promise<void>>();
  private stopped = new Set<string>();
  setWatching = (id: string, watching: boolean) => {
    if (!this.snapshot.shares.some(s => s.id === id)) return;
    if (watching) this.stopped.delete(id);
    else this.stopped.add(id);
    this.publishShares();
  };
  private failures = new Map<string, Map<string, string>>();
  private roomError(roomId: string, error: string, operation = "connection") {
    const failures = this.failures.get(roomId) ?? new Map<string, string>();
    if (error && /^(peer|admission|path):/.test(operation)) {
      const id = operation.slice(operation.indexOf(":") + 1);
      const member = this.rooms().find(room => room.id === roomId)?.members?.find(p => p.id === id);
      if (member?.name) error = member.name.slice(0, 80) + " — " + error;
    }
    if (error) failures.set(operation, error);
    else failures.delete(operation);
    this.failures.set(roomId, failures);
    const errorsByRoom = { ...this.snapshot.errorsByRoom, [roomId]: [...failures.values()].join(" ") };
    this.publish({ errorsByRoom, error: Object.values(errorsByRoom).find(Boolean) ?? "" });
    const queue = this.queues.get(roomId);
    if (queue) {
      if (error && !operation.startsWith("path:")) this.scheduleRoomRecovery(queue);
      else if (!this.hasRetryableFailure(roomId)) this.cancelRoomRecovery(queue);
    }
  }
  private hasRetryableFailure(roomId: string) {
    return [...(this.failures.get(roomId)?.keys() ?? [])].some(key => !key.startsWith("path:"));
  }
  private cancelRoomRecovery(queue: RoomQueue) {
    if (queue.recoveryTimer) clearTimeout(queue.recoveryTimer);
    queue.recoveryTimer = undefined;
    queue.recoveryAttempts = 0;
  }
  private scheduleRoomRecovery(queue: RoomQueue) {
    if (!this.isCurrent(queue) || queue.recoveryTimer) return;
    const delay = Math.min(15_000, 1_000 * 2 ** Math.min(queue.recoveryAttempts ?? 0, 4));
    const timer = setTimeout(() => {
      queue.recoveryTimer = undefined;
      if (!this.isCurrent(queue) || !this.hasRetryableFailure(queue.roomId)) return;
      queue.recoveryAttempts = (queue.recoveryAttempts ?? 0) + 1;
      // Retrying only this room preserves healthy peers, capture and other rooms.
      void this.retryRoom(queue, undefined, true).finally(() => {
        if (this.isCurrent(queue) && this.hasRetryableFailure(queue.roomId))
          this.scheduleRoomRecovery(queue);
      });
    }, delay);
    (timer as unknown as {unref?:()=>void}).unref?.();
    queue.recoveryTimer = timer;
  }
  private resetPeerReception(c: Context, peerId: string, membershipChanged = true) {
    c.reports.delete(peerId);
    c.closedControls.delete(peerId);
    if (membershipChanged) {
      c.peerRecoveryUntil.delete(peerId);
      c.pendingStops.delete(peerId);
      c.videoRequests.delete(peerId);
      for (const kind of ["screen","camera"]) {
        const operation = "activity:" + peerId + ":" + kind;
        if (this.failures.get(c.roomId)?.has(operation)) this.roomError(c.roomId, "", operation);
      }
    }
    c.sent.delete(peerId);
    for (const [key, item] of c.streams) {
      if (item.peerId !== peerId) continue;
      item.cleanup();
      c.streams.delete(key);
    }
  }
  private selfId(roomId:string){return this.rooms().find(r=>r.id===roomId)?.selfId ?? this.client.identity.id;}
  private sequence = 0;
  private arrival = 0;
  private screen: MediaStream | null = null;
  private screenRoom: string | null = null;
  private camera: MediaStream | null = null;
  private cameraRoom: string | null = null;
  private sourceName = "";
  private quality: Quality = defaultQuality;
  constructor(
    private client: PilotClientPort,
    private factory: Factory = (id, ice, events) =>
      new MeshWebRTCTransport(id, ice, events, { maxRemotePeers: 31 }),
  ) {}
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(next: Partial<PeerSnapshot>) {
    this.snapshot = { ...this.snapshot, ...next };
    this.listeners.forEach((l) => l());
  }
  private isCurrent(queue: RoomQueue) {
    return !this.disposed && this.queues.get(queue.roomId) === queue;
  }
  private hasContext(c: Context) {
    return this.contexts.get(c.roomId) === c;
  }
  private enqueue(queue: RoomQueue, action: () => Promise<void>) {
    queue.tail = queue.tail
      .then(async () => {
        if (this.isCurrent(queue)) await action();
      })
      .catch(() => {
        if (this.isCurrent(queue))
          this.roomError(queue.roomId, "Falha ao atualizar a sessão de mídia.");
      });
    return queue.tail;
  }
  settled = async () => {
    const work = Array.from(this.queues.values(), queue => queue.tail);
    await Promise.all([...work, ...this.leaving]);
  };
  private async reconcileRooms(affected?: ReadonlySet<string | null>) {
    if (this.disposed) return;
    const joined = new Set(this.rooms().map(room => room.id));
    let removed = false;
    for (const id of this.queues.keys()) {
      if (joined.has(id)) continue;
      removed = true;
      this.cancelRoomRecovery(this.queues.get(id)!);
      this.queues.delete(id);
      this.leave(id);
      if (this.screenRoom === id) {
        this.screenRoom = null;
        this.screen = null;
        this.sourceName = "";
      }
      if (this.cameraRoom === id) {
        this.cameraRoom = null;
        this.camera = null;
      }
      for (const shareId of this.stopped)
        if (shareId.startsWith(id + ":")) this.stopped.delete(shareId);
      this.failures.delete(id);
      this.roomError(id, "");
    }
    if (removed) this.publishShares();
    const pending: Promise<void>[] = [];
    for (const id of joined) {
      if (affected && !affected.has(id)) continue;
      let queue = this.queues.get(id);
      if (!queue) {
        queue = { roomId: id, tail: Promise.resolve() };
        this.queues.set(id, queue);
      }
      pending.push(this.scheduleReconcile(queue));
    }
    await Promise.all(pending);
  }
  private scheduleReconcile(queue: RoomQueue) {
    // Roster updates waiting for a running operation can share the latest snapshot.
    queue.pendingReconcile ??= this.enqueue(queue, async () => {
      queue.pendingReconcile = undefined;
      await this.reconcile(queue);
    });
    return queue.pendingReconcile;
  }
  start() {
    if (this.subscriptions.length || this.disposed) return;
    this.subscriptions = [
      this.client.subscribe(() => {
        void this.reconcileRooms();
      }),
      this.client.onSignal((signal) => {
        const queue = this.queues.get(signal.roomId);
        if (queue) void this.enqueue(queue, async () => {
          try {
            await this.receive(signal);
          } catch {
            if (this.isCurrent(queue))
              this.roomError(signal.roomId, "Falha ao receber a sinalização de mídia.", "peer:" + signal.from);
          }
        });
      }),
    ];
    void this.reconcileRooms();
  }
  setLocalStream = (
    stream: MediaStream | null,
    name: string,
    roomId?: string | null,
    quality: Quality = defaultQuality,
  ) => {
    const previousRoom = this.screenRoom;
    this.screen = stream;
    this.sourceName = name;
    this.quality = quality;
    this.screenRoom = stream
      ? (roomId ?? this.screenRoom ?? this.client.getSnapshot().activeRoomId)
      : null;
    return this.reconcileRooms(new Set([previousRoom, this.screenRoom]));
  };
  setCameraStream = (stream: MediaStream | null, roomId: string | null) => {
    const previousRoom = this.cameraRoom;
    this.camera = stream;
    this.cameraRoom = stream ? roomId : null;
    return this.reconcileRooms(new Set([previousRoom, this.cameraRoom]));
  };
  private rooms() {
    const state = this.client.getSnapshot();
    const joined =
      state.joinedRoomIds ?? (state.activeRoomId ? [state.activeRoomId] : []);
    return !state.terminalRoomClosure && (state.status === "connected" || state.status === "reconnecting")
      ? state.rooms.filter((r) => joined.includes(r.id))
      : [];
  }
  private async reconcile(queue: RoomQueue) {
    const room = this.rooms().find(r => r.id === queue.roomId);
    if (room && this.client.getSnapshot().status === "connected" && !room.connectionError) {
      try {
        let context = this.contexts.get(room.id);
        const localPeerId = this.selfId(room.id);
        const localEpoch = room.members?.find(member => member.id === localPeerId)?.connectionId ?? "";
        if (context && (context.localPeerId !== localPeerId || context.localEpoch !== localEpoch)) {
          // Host handover can keep the room visible while replacing its local
          // signaling identity. An RTC created for the old identity cannot use
          // the new identity's offer-collision role or remote connection epochs.
          this.leave(room.id);
          // Activity requests belong to the retired transport. They cannot be
          // retried by the new context, whose receivers send fresh receipts.
          for (const operation of this.failures.get(room.id)?.keys() ?? []) {
            if (operation.startsWith("activity:")) this.roomError(room.id, "", operation);
          }
          context = undefined;
        }
        if (!context) {
          const generation = ++this.sequence;
          const valid = () =>
            !this.disposed &&
            this.contexts.get(room.id)?.generation === generation;
          const signal = (
            target: string,
            kind: Signal["kind"],
            payload: unknown,
          ) =>
            valid()
              ? this.client
                  .request("signal", { roomId: room.id, target, kind, payload })
                  .then(() => {})
              : Promise.resolve();
          const transport = this.factory(
            this.selfId(room.id),
            this.client.getSnapshot().iceServers,
            {
              sendOffer: (id, payload) => signal(id, "offer", payload),
              sendAnswer: (id, payload) => signal(id, "answer", payload),
              sendIce: (id, payload) => signal(id, "ice", payload),
              onPeerReset: (id) => {
                const c = this.contexts.get(room.id);
                if (!valid() || !c?.members.has(id)) return;
                this.resetPeerReception(c, id, false);
                c.states.set(id, "connecting");
                c.peerRecoveryUntil.set(id, Date.now() + MEDIA_RECOVERY_GRACE_MS);
                this.publishShares();
                // Mesh revokes media on recreation. Re-admit only the same room
                // member after the new connection has finished its SDP operation.
                const epoch = c.members.get(id);
                void this.enqueue(queue, async () => {
                  const member = this.rooms().find(r => r.id === room.id)?.members?.find(p => p.id === id);
                  if (!valid() || !member || (member.connectionId ?? "") !== epoch || c.members.get(id) !== epoch) return;
                  await c.transport.authorizePeerMedia(id);
                  if (!valid()) return;
                  const requests = c.videoRequests.get(id);
                  if (requests) {
                    for (const request of requests.values()) request.retry = true;
                    await this.applyViewingStops(c, id);
                  }
                });
              },
              onDataMessage: (id, data) => {
                const c = this.contexts.get(room.id);
                if (!valid() || !c?.members.has(id) || data.length > 24000) return;
                try {
                  const report = JSON.parse(data);
                  if (report?.type !== "oleaf-viewing-v1" || (report.roomId !== undefined && report.roomId !== room.id)) return;
                  const sources = readSourceKeys(report.sources);
                  if (!sources) return;
                  const stopped = report.stoppedSources === undefined ? new Set<string>() : readSourceKeys(report.stoppedSources);
                  if (!stopped || (report.stoppedSources !== undefined && report.roomId !== room.id) ||
                      [...stopped].some(key => sources.has(key))) return;
                  c.reports.set(id, sources);
                  if (report.stoppedSources !== undefined) this.queueViewingStops(c, id, stopped);
                  this.publishShares();
                } catch { /* Ignore unrelated data channel messages. */ }
              },
              onDataState: (id, state) => {
                const c = this.contexts.get(room.id);
                if (!valid() || !c?.members.has(id)) return;
                c.sent.delete(id);
                if (state === "closed") c.closedControls.add(id);
                if (state === "open") c.closedControls.delete(id);
                if (state !== "open") {
                  c.reports.delete(id);
                }
                this.publishShares();
              },
              onRemoteStream: (id, stream) => {
                const c = this.contexts.get(room.id);
                if (valid() && c?.members.has(id)) this.remote(c, id, stream);
              },
              onConnectionState: (id, state) => {
                const c = this.contexts.get(room.id);
                if (valid() && c?.members.has(id)) {
                  c.states.set(id, state);
                  if (["disconnected","closed","failed"].includes(state)) {
                    c.reports.delete(id);
                    c.sent.delete(id);
                  }
                  this.publishShares();
                  if (state === "connected") {
                    this.roomError(room.id, "", "peer:" + id);
                    this.roomError(room.id, "", "path:" + id);
                  }
                  if (state === "failed")
                    this.roomError(room.id, "Falha na conexão de mídia. Tentando restabelecer a transmissão…", "path:" + id);
                }
              },
              onNegotiationError: (id) => {
                if (valid() && this.contexts.get(room.id)?.members.has(id))
                  this.roomError(room.id, "Falha ao negociar vídeo. Tente reconectar.", "peer:" + id);
              },
              onVideoActivityResult: (id, kind, streamId, active, applied) => {
                const c = this.contexts.get(room.id);
                if (valid() && c?.members.has(id)) this.finishViewingRequest(c, id, kind, streamId, active, applied);
              },
            },
          );
          context = {
            roomId: room.id,
            localPeerId,
            localEpoch,
            transport,
            members: new Map(),
            streams: new Map(),
            published: [],
            videoOptions: new Map(),
            announced: new Map(),
            states: new Map(),
            reports: new Map(),
            videoRequests: new Map(),
            pendingStops: new Map(),
            closedControls: new Set(),
            sent: new Map(),
            missingVideoTimers: new Map(),
            peerRecoveryUntil: new Map(),
            generation,
          };
          this.contexts.set(room.id, context);
          transport.requireMediaAuthorization();
          await transport.join({
            roomId: room.id,
            localPeerId: this.selfId(room.id),
          });
          if (!this.isCurrent(queue)) return;
        }
        const members = (room.members ?? []).filter(
          (p) => p.id && p.id !== this.selfId(room.id),
        );
        for(const operation of this.failures.get(room.id)?.keys() ?? []) {
          const prefix = /^(admission|peer|path):/.exec(operation)?.[0];
          if(prefix && !members.some(member=>member.id===operation.slice(prefix.length)))this.roomError(room.id,'',operation);
        }
        for (const [id, epoch] of context.members)
          if (
            !members.some((p) => p.id === id && (p.connectionId ?? "") === epoch)
          ) {
            await context.transport.disconnectPeer(id);
            if (!this.isCurrent(queue)) return;
            context.members.delete(id);
            this.roomError(room.id, "", "peer:" + id);
            this.roomError(room.id, "", "path:" + id);
            context.states.delete(id);
            this.resetPeerReception(context, id);
          }
        for (const member of members)
          if (!context.members.has(member.id!)) {
            const id = member.id!;
            const epoch = member.connectionId ?? "";
            const currentMember = () => this.isCurrent(queue) && this.rooms()
              .find(r => r.id === room.id)?.members?.some(p => p.id === id && (p.connectionId ?? "") === epoch);
            if (!currentMember()) return;
            context.members.set(id, epoch);
            context.states.set(id, "connecting");
            try {
              await context.transport.connectPeer(id, false);
              if (!currentMember()) return;
              await context.transport.authorizePeerMedia(id);
              if (!currentMember()) return;
              await context.transport.connectPeer(id, this.selfId(room.id) < id);
              if (!currentMember()) return;
              if (this.failures.get(room.id)?.has("admission:" + id)) this.roomError(room.id, "", "admission:" + id);
            } catch {
              if (!this.isCurrent(queue)) return;
              context.members.delete(id);
              context.states.delete(id);
              this.resetPeerReception(context, id);
              await context.transport.disconnectPeer(id);
              if (!this.isCurrent(queue)) return;
              this.roomError(room.id, "Falha ao conectar participante. Tente reconectar.", "admission:" + id);
            }
          }
        await this.sync(context);
        if (!this.isCurrent(queue)) return;
        if (this.failures.get(room.id)?.has("sync")) this.roomError(room.id, "", "sync");
      } catch {
        if (this.isCurrent(queue))
          this.roomError(room.id, "Não foi possível sincronizar a mídia desta sala. Tentando recuperar automaticamente…", "sync");
      }
    }
    if (this.isCurrent(queue)) this.publishShares();
  }
  private async receive(signal: Signal) {
    const c = this.contexts.get(signal.roomId);
    if (
      !c ||
      !this.rooms().some((r) => r.id === signal.roomId) ||
      !c.members.has(signal.from) ||
      (signal.connectionId !== undefined &&
        signal.connectionId !== c.members.get(signal.from))
    )
      return;
    if (signal.kind === "offer")
      await c.transport.acceptOffer(
        signal.from,
        signal.payload as RTCSessionDescriptionInit,
      );
    else if (signal.kind === "answer")
      await c.transport.acceptAnswer(
        signal.from,
        signal.payload as RTCSessionDescriptionInit,
      );
    else if (signal.kind === "ice")
      await c.transport.addIceCandidate(
        signal.from,
        signal.payload as RTCIceCandidateInit,
      );
  }
  private roomCanSignal(roomId: string) {
    return this.client.getSnapshot().status === "connected" &&
      this.rooms().some(room => room.id === roomId && !room.connectionError);
  }
  private async recoverPeer(c: Context, peerId: string) {
    const room = this.rooms().find(room => room.id === c.roomId);
    const member = room?.members?.find(member => member.id === peerId);
    if (!this.hasContext(c) || !this.roomCanSignal(c.roomId) || !member ||
        c.members.get(peerId) !== (member.connectionId ?? "") ||
        (c.peerRecoveryUntil.get(peerId) ?? 0) > Date.now()) return;

    c.peerRecoveryUntil.set(peerId, Date.now() + MEDIA_RECOVERY_GRACE_MS);
    try {
      await c.transport.recoverPeer(peerId);
      if (!this.hasContext(c)) return;
      this.roomError(c.roomId, "", "peer:" + peerId);
    } catch (error) {
      c.peerRecoveryUntil.delete(peerId);
      throw error;
    }
  }
  private watchMissingVideo(c: Context, missing: ReadonlySet<string>) {
    for (const [id, timer] of c.missingVideoTimers) {
      if (missing.has(id)) continue;
      clearTimeout(timer);
      c.missingVideoTimers.delete(id);
    }
    const queue = this.queues.get(c.roomId);
    if (!queue) return;
    for (const id of missing) {
      if (c.missingVideoTimers.has(id)) continue;
      // Allow ontrack and the room's sharing announcement to arrive in either order.
      const timer = setTimeout(() => {
        void this.enqueue(queue, async () => {
          if (!this.hasContext(c) || c.missingVideoTimers.get(id) !== timer) return;
          // A stop announcement can arrive while this attempt waits behind SDP.
          this.publishShares();
          if (c.missingVideoTimers.get(id) !== timer) return;
          c.missingVideoTimers.delete(id);
          try {
            await this.recoverPeer(c, id);
          } catch {
            if (this.hasContext(c))
              this.roomError(c.roomId, "Não foi possível restabelecer o vídeo.", "peer:" + id);
          }
          if (this.hasContext(c)) this.publishShares();
        });
      }, MEDIA_RECOVERY_GRACE_MS);
      (timer as unknown as {unref?: () => void}).unref?.();
      c.missingVideoTimers.set(id, timer);
    }
  }
  private async sync(c: Context) {
    const next: Publication[] = [];
    if (this.screen && this.screenRoom === c.roomId)
      for (const track of this.screen
        .getTracks()
        .filter((t) => t.readyState !== "ended"))
        next.push({ track, stream: this.screen, kind: "screen" });
    if (this.camera && this.cameraRoom === c.roomId)
      for (const track of this.camera
        .getVideoTracks()
        .filter((t) => t.readyState !== "ended"))
        next.push({ track, stream: this.camera, kind: "camera" });
    // replaceTrack preserves the receiver's track and stream IDs. Keep that
    // negotiated group for this continuous publication, also for late joiners.
    for (const publication of next) {
      const existing = c.published.find(p => p.kind === publication.kind);
      if (existing) publication.stream = existing.stream;
    }
    const replacements = new Set<MediaStreamTrack>();
    for (const old of c.published)
      if (!next.some((p) => p.track === old.track)) {
        const replacement = next.find(
          (p) => p.kind === old.kind && p.track.kind === old.track.kind,
        );
        if (replacement) {
          await c.transport.replacePublishedTrack(
            old.track,
            replacement.track,
            replacement.stream,
          );
          if (!this.hasContext(c)) return;
          const options = c.videoOptions.get(old.track);
          if (options) c.videoOptions.set(replacement.track, options);
          replacements.add(replacement.track);
        } else {
          await c.transport.unpublishTrack(old.track);
          if (!this.hasContext(c)) return;
        }
        c.videoOptions.delete(old.track);
      }
    for (const p of next) {
      const options =
        p.kind === "screen"
          ? senderQuality(this.quality)
          : {
              source: "camera" as const,
              maxFramerate: 30,
              targetWidth: 1280,
              targetHeight: 720,
            };
      const signature = JSON.stringify(options);
      if (
        !c.published.some((old) => old.track === p.track) &&
        !replacements.has(p.track)
      ) {
        await c.transport.publishTrack(
          p.track,
          p.stream,
          p.track.kind === "video" ? options : undefined,
        );
        if (!this.hasContext(c)) return;
        if (p.track.kind === "video") c.videoOptions.set(p.track, signature);
      } else if (
        p.track.kind === "video" &&
        c.videoOptions.get(p.track) !== signature &&
        c.transport.configurePublishedVideoTrack
      ) {
        await c.transport.configurePublishedVideoTrack(p.track, options);
        if (!this.hasContext(c)) return;
        c.videoOptions.set(p.track, signature);
      }
    }
    c.published = next;
    const publishedKeys = new Set(next.filter(p => p.track.kind === "video")
      .map(p => sourceKey(this.selfId(c.roomId), p.kind, p.stream.id)));
    for (const requests of c.videoRequests.values())
      for (const key of requests.keys()) if (!publishedKeys.has(key)) requests.delete(key);
    for (const kind of ["screen", "camera"] as const) {
      const published = next.find(
        (p) => p.kind === kind && p.track.kind === "video",
      );
      if (!published) {
        for (const id of c.videoRequests.keys()) {
          const operation = "activity:" + id + ":" + kind;
          if (this.failures.get(c.roomId)?.has(operation)) this.roomError(c.roomId, "", operation);
        }
      }
      const data = {
        roomId: c.roomId,
        kind,
        sharing: !!published,
        sourceName:
          kind === "screen" && published ? this.sourceName.slice(0, 160) : "",
        streamId: published?.stream.id ?? "",
      };
      const signature = JSON.stringify(data);
      const currentSelf=this.rooms().find(room=>room.id===c.roomId)?.members?.find(member=>member.id===this.selfId(c.roomId));
      if(published&&currentSelf){
        const advertised=kind==='screen'?currentSelf.sharing&&currentSelf.streamId:currentSelf.cameraSharing&&currentSelf.cameraStreamId;
        if(advertised!==published.stream.id)c.announced.delete(kind);
      }
      if (!published && !c.announced.has(kind)) {
        const self = this.rooms().find(room => room.id === c.roomId)?.members?.find(member => member.id === this.selfId(c.roomId));
        const previouslyActive = kind === "screen" ? self?.sharing : self?.cameraSharing;
        if (!previouslyActive) {
          c.announced.set(kind, signature);
          continue;
        }
      }
      if (c.announced.get(kind) !== signature) {
        c.announced.set(kind, signature);
        try {
          await this.client.request("sharing", data);
          if (!this.hasContext(c)) return;
        } catch (e) {
          c.announced.delete(kind);
          throw e;
        }
      }
    }
  }
  private queueViewingStops(c: Context, peerId: string, sources: Set<string>) {
    const queue = this.queues.get(c.roomId);
    if (!queue || !this.hasContext(c)) return;
    const pending = c.pendingStops.get(peerId);
    if (pending) {
      pending.sources = sources;
      return;
    }
    const receipt = { sources };
    const epoch = c.members.get(peerId);
    c.pendingStops.set(peerId, receipt);
    void this.enqueue(queue, async () => {
      if (c.pendingStops.get(peerId) !== receipt) return;
      c.pendingStops.delete(peerId);
      const member = this.rooms().find(r => r.id === c.roomId)?.members?.find(p => p.id === peerId);
      if (!this.hasContext(c) || !member ||
          (member.connectionId ?? "") !== epoch || c.members.get(peerId) !== epoch) return;
      await this.applyViewingStops(c, peerId, receipt.sources);
    });
  }
  // Without a new receipt, retry only the desired activities that failed.
  private async applyViewingStops(c: Context, peerId: string, stopped?: Set<string>) {
    const requests = c.videoRequests.get(peerId) ?? new Map<string, { paused: boolean; retry: boolean }>();
    c.videoRequests.set(peerId, requests);
    for (const p of c.published) {
      if (p.track.kind !== "video") continue;
      const key = sourceKey(this.selfId(c.roomId), p.kind, p.stream.id);
      const previous = requests.get(key);
      if (!stopped && !previous?.retry) continue;
      const pause = stopped ? stopped.has(key) : previous!.paused;
      if ((previous?.paused ?? false) === pause && !previous?.retry) continue;
      const request = { paused: pause, retry: false };
      requests.set(key, request);
      const current = () => this.hasContext(c) && c.videoRequests.get(peerId)?.get(key) === request;
      await c.transport.setPeerVideoActive(peerId, p.track, !pause).then(result => {
        if (current() && result !== "deferred")
          this.finishViewingRequest(c, peerId, p.kind, p.stream.id, !pause, true);
      }, () => {
        if (current()) this.finishViewingRequest(c, peerId, p.kind, p.stream.id, !pause, false);
      });
      if (!this.hasContext(c)) return;
    }
  }
  private finishViewingRequest(c: Context, peerId: string, kind: Publication["kind"], streamId: string, active: boolean, applied: boolean) {
    const key = sourceKey(this.selfId(c.roomId), kind, streamId);
    const request = c.videoRequests.get(peerId)?.get(key);
    if (!request || request.paused === active) return;
    request.retry = !applied;
    const operation = "activity:" + peerId + ":" + kind;
    if (applied) {
      if (this.failures.get(c.roomId)?.has(operation)) this.roomError(c.roomId, "", operation);
    } else {
      const name = this.rooms().find(r=>r.id===c.roomId)?.members?.find(m=>m.id===peerId)?.name;
      this.roomError(c.roomId, "Falha ao atualizar o envio de vídeo para " + (name || "o participante") + ".", operation);
    }
  }
  private remote(c: Context, peerId: string, stream: MediaStream) {
    const key = peerId + ":" + stream.id,
      previous = c.streams.get(key);
    previous?.cleanup();
    const changed = () => {
        if (this.hasContext(c) && c.streams.get(key)?.stream === stream) this.publishShares();
      },
      tracks = stream.getTracks();
    tracks.forEach((t) => {
      t.addEventListener("unmute", changed);
      t.addEventListener("mute", changed);
      t.addEventListener("ended", changed);
    });
    const cleanup = () =>
      tracks.forEach((t) => {
        t.removeEventListener("unmute", changed);
        t.removeEventListener("mute", changed);
        t.removeEventListener("ended", changed);
      });
    c.streams.set(key, {
      peerId,
      stream,
      cleanup,
      createdAt: previous?.createdAt ?? Date.now(),
      arrival: ++this.arrival,
    });
    this.publishShares();
  }
  private pruneStreams(c: Context, room: RoomRecord) {
    if (c.pruneTimer) clearTimeout(c.pruneTimer);
    c.pruneTimer = undefined;
    const now = Date.now(),
      active = new Set<string>();
    for (const member of room.members ?? []) {
      if (member.sharing && member.streamId)
        active.add(member.id + ":" + member.streamId);
      if (member.cameraSharing && member.cameraStreamId)
        active.add(member.id + ":" + member.cameraStreamId);
    }
    const drop = (key: string, item: ReceivedStream) => {
      item.cleanup();
      c.streams.delete(key);
    };
    const groups = new Map<string, [string, ReceivedStream][]>();
    for (const [key, item] of c.streams) {
      const tracks = item.stream.getTracks();
      if (
        !tracks.length ||
        tracks.every((t) => t.readyState === "ended") ||
        !c.members.has(item.peerId) ||
        (!active.has(key) && now - item.createdAt >= 15000)
      ) {
        drop(key, item);
        continue;
      }
      const values = groups.get(item.peerId) ?? [];
      values.push([key, item]);
      groups.set(item.peerId, values);
    }
    for (const values of groups.values()) {
      values.sort(
        (a, b) =>
          Number(active.has(b[0])) - Number(active.has(a[0])) ||
          b[1].arrival - a[1].arrival,
      );
      for (const [key, item] of values.slice(4)) drop(key, item);
    }
    const pending = [...c.streams].filter(([key]) => !active.has(key));
    if (pending.length) {
      const expires = Math.min(
        ...pending.map(([, item]) => item.createdAt + 15000),
      );
      c.pruneTimer = setTimeout(
        () => {
          c.pruneTimer = undefined;
          if (!this.disposed && this.contexts.get(c.roomId) === c)
            this.publishShares();
        },
        Math.max(1, expires - now),
      );
    }
  }
  private publishShares() {
    const shares: RemoteShare[] = [],
      peers: PeerSnapshot["peers"] = [];
    const viewers: Record<string, string[]> = {};
    const signalingAvailable = this.client.getSnapshot().status === "connected";
    for (const room of this.rooms()) {
      const c = this.contexts.get(room.id);
      if (!c) continue;
      this.pruneStreams(c, room);
      const stoppedSources = new Set<string>();
      const missingVideo = new Set<string>();
      const watchVideo = signalingAvailable && !room.connectionError;
      for (const [id, state] of c.states)
        peers.push({ id, state, roomId: room.id });
      for (const member of room.members ?? []) {
        if (!member.id || member.id === this.selfId(c.roomId)) continue;
        for (const kind of ["screen", "camera"] as const) {
          const active =
            kind === "screen" ? member.sharing : member.cameraSharing;
          const streamId =
            kind === "screen" ? member.streamId : member.cameraStreamId;
          if (!active) continue;
          const item = streamId
            ? c.streams.get(member.id + ":" + streamId)
            : kind === "camera" ? undefined : [...c.streams.values()].find(
                (s) =>
                  s.peerId === member.id &&
                  s.stream.id !== member.cameraStreamId,
              );
          const shareId = room.id + ":" + member.id + ":" + kind;
          const paused = this.stopped.has(shareId);
          const advertised = streamId || item?.stream.id;
          if (paused && advertised) stoppedSources.add(sourceKey(member.id, kind, advertised));
          for (const t of item?.stream.getTracks() ?? []) {
            if (t.enabled === paused) t.enabled = !paused;
          }
          const playable =
            item?.stream
              .getVideoTracks()
              // Chromium can present decoded frames while muted remains true
              // after a duplex reconnect. An exact announced MSID is playable.
              .some((t) => t.readyState === "live" && (!!streamId || !t.muted || paused));
          if (item && playable)
            shares.push({
              id: shareId,
              roomId: room.id,
              peerId: member.id,
              name: member.name,
              kind,
              sourceName:
                kind === "camera"
                  ? "Câmera"
                  : member.sourceName || "Tela compartilhada",
              stream: item.stream,
            });
          else if (watchVideo && streamId && !paused && c.states.get(member.id) === "connected" &&
                   c.members.get(member.id) === (member.connectionId ?? ""))
            missingVideo.add(member.id);
        }
      }
      this.watchMissingVideo(c, missingVideo);
      const self = this.selfId(room.id);
      const sources = shares.filter(s => s.roomId === room.id);
      const receiving = new Set<string>();
      for (const s of sources) {
        const enabled = !this.stopped.has(s.id!);
        if (enabled && !["disconnected", "failed", "closed"].includes(c.states.get(s.peerId) ?? ""))
          receiving.add(JSON.stringify([s.peerId, s.kind, s.stream.id]));
      }
      const payload = JSON.stringify({ type: "oleaf-viewing-v1", roomId: room.id, sources: [...receiving].sort(),
        stoppedSources: [...stoppedSources].sort() });
      for (const id of c.members.keys()) {
        if (c.sent.get(id) === payload) continue;
        try {
          if (c.transport.sendData?.(payload, id)) c.sent.set(id, payload);
        } catch {
          // A closing channel will replay the current receipt on its next open event.
          c.sent.delete(id);
        }
      }
      const viewersFor = (publisher: string, kind: string, streamId: string) => {
        const key = JSON.stringify([publisher, kind, streamId]);
        const ids = [...c.reports].filter(([id, report]) => id !== publisher && report.has(key)).map(([id]) => id);
        if (receiving.has(key)) ids.push(self);
        return ids;
      };
      for (const s of sources) viewers[s.id!] = viewersFor(s.peerId, s.kind!, s.stream.id);
      for (const p of c.published) viewers[room.id + ":local-" + p.kind] = viewersFor(self, p.kind, p.stream.id);
    }
    this.publish({ shares, peers, viewers, stoppedIds: [...this.stopped] });
  }
  private clearContext(c: Context) {
    if (c.pruneTimer) clearTimeout(c.pruneTimer);
    c.pruneTimer = undefined;
    c.streams.forEach((s) => s.cleanup());
    c.streams.clear();
    c.missingVideoTimers.forEach(timer => clearTimeout(timer));
    c.missingVideoTimers.clear();
    c.members.clear();
    c.videoOptions.clear();
    c.published = [];
  }
  private leave(roomId: string) {
    const context = this.contexts.get(roomId);
    if (!context) return;
    this.contexts.delete(roomId);
    this.clearContext(context);
    const task = context.transport.leave().catch(() => {});
    this.leaving.add(task);
    void task.then(() => this.leaving.delete(task));
  }
  retry = async (roomId?: string, peerId?: string) => {
    const queues = [...this.queues.values()].filter(queue => !roomId || queue.roomId === roomId);
    await Promise.all(queues.map(queue => this.retryRoom(queue, peerId)));
  };
  private retryRoom(queue: RoomQueue, peerId?: string, automatic = false) {
    queue.pendingRetries ??= new Map();
    const pending = queue.pendingRetries.get(peerId);
    if (pending) return pending;
    const retry = this.enqueue(queue, async () => {
      const c = this.contexts.get(queue.roomId);
      if (!c || !this.roomCanSignal(c.roomId)) return;
      try {
        if (peerId) {
          await this.recoverPeer(c, peerId);
          return;
        }
        const failures = this.failures.get(c.roomId);
        const affected = [...c.members.keys()].filter(id => {
          const recovering = ["failed", "disconnected", "closed"].includes(c.states.get(id) ?? "");
          // ICE drops and stalled handshakes have their own watchdog in Mesh.
          if (automatic) return !recovering && failures?.has("peer:" + id);
          return recovering || failures?.has("peer:" + id) || c.closedControls.has(id);
        });
        for (const id of affected) {
          await this.recoverPeer(c, id);
          if (!this.isCurrent(queue)) return;
        }
        if ([...(failures?.keys() ?? [])].some(key => key.startsWith("admission:"))) {
          await this.reconcile(queue);
          if (!this.isCurrent(queue)) return;
        }
        await this.sync(c);
        if (!this.isCurrent(queue)) return;
        for (const id of c.videoRequests.keys()) {
          if (c.members.has(id)) await this.applyViewingStops(c, id);
          if (!this.isCurrent(queue)) return;
        }
        this.roomError(c.roomId, "", "sync");
        this.roomError(c.roomId, "");
      } catch {
        if (this.isCurrent(queue))
          this.roomError(c.roomId, "Não foi possível reconectar a mídia desta sala.", peerId ? "peer:" + peerId : "connection");
      }
    }).finally(() => queue.pendingRetries?.delete(peerId));
    queue.pendingRetries.set(peerId, retry);
    return retry;
  }
  diagnose = async () => {
    const reports = await Promise.all([...this.contexts.values()].map(async context => ({
      context,
      peers: await context.transport.collectDiagnostics(),
    })));
    const diagnostics = reports
      .filter(({ context }) => this.hasContext(context))
      .flatMap(({ context, peers }) => peers.map(peer => ({ ...peer, roomId: context.roomId })));
    if (!this.disposed) this.publish({ diagnostics });
    return diagnostics;
  };
  close = () => {
    if (this.disposed) return;
    this.disposed = true;
    this.subscriptions.splice(0).forEach((off) => off());
    this.queues.forEach(queue => this.cancelRoomRecovery(queue));
    this.queues.clear();
    for (const id of this.contexts.keys()) this.leave(id);
    this.stopped.clear();
    this.failures.clear();
    this.publish({ shares: [], peers: [], diagnostics: [], stoppedIds: [], viewers: {}, errorsByRoom: {}, error: "" });
  };
}
