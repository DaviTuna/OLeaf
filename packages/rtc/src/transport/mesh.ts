import type { IceCandidatePayload, PeerState } from "@risk/protocol";
import { logger } from "@risk/shared";
import {
  classifySelectedConnectionPath,
  type NetworkInterfaceDescriptor,
} from "../connection-path";
import {
  CONTROL_CHANNEL_LABEL,
  MAX_CONTROL_MESSAGE_BYTES,
  MAX_DATA_BUFFER_BYTES,
  MAX_TRANSFER_FRAME_BYTES,
  TRANSFER_BUFFER_WAIT_TIMEOUT_MS,
  TRANSFER_CHANNEL_LABEL,
  TRANSFER_HIGH_WATER_MARK_BYTES,
  TRANSFER_LOW_WATER_MARK_BYTES,
  encodedMessageSize,
  exactArrayBuffer,
} from "../data/messages";
import {
  connectionPathSignature,
  summarizePeerStats,
  type OutboundBytesSample,
} from "../diagnostics/stats";
import type {
  CallTransportJoinOptions,
  MeshCallTransport,
  PeerConnectionDiagnostics,
  TransportEvents,
} from "./call-transport";
import {
  resolveVideoSenderPolicy,
  type VideoPublicationOptions,
} from "../video-encoding";
import { isMLineOrderMismatch } from "./negotiation";
import { preferH264 } from "./video-codecs";
import { createMeshPeerEntry, type MeshPeerEntry as PeerEntry } from "./peer";
import { addOrQueueIceCandidate, flushPendingIceCandidates } from "./ice";
import {
  prepareLocalIceCandidate,
  prepareLocalSessionDescription,
  type MeshTransportOptions,
  type RtcNetworkPreference,
} from "./network-policy";

const DEFAULT_MAX_REMOTE_PEERS = 5;
const DISCONNECTED_RECOVERY_DELAY_MS = 4_000;
const MAX_RECOVERY_DELAY_MS = 30_000;
const RECREATE_PEER_EVERY_ATTEMPTS = 3;
const HANDSHAKE_TIMEOUT_MS = 30_000;
const MAX_HANDSHAKE_TIMEOUT_MS = 120_000;

export class MeshWebRTCTransport implements MeshCallTransport {
  readonly kind = "mesh" as const;
  private readonly peers = new Map<string, PeerEntry>();
  private readonly localTracks = new Map<
    string,
    {
      track: MediaStreamTrack;
      stream: MediaStream;
      video?: VideoPublicationOptions;
      activity: Map<string, { active: boolean; pending: boolean }>;
    }
  >();
  private readonly mediaAuthorizedPeers = new Set<string>();
  private readonly pendingRemoteStreams = new Map<
    string,
    Map<string, MediaStream>
  >();
  private readonly activeRemoteStreams = new Map<
    string,
    Map<string, MediaStream>
  >();
  private readonly recoveryTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();
  private readonly recoveryAttempts = new Map<string, number>();
  private readonly handshakeTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private mediaAuthorizationRequired = false;
  private readonly previousOutboundBytes = new Map<
    string,
    OutboundBytesSample
  >();
  private readonly previousConnectionPaths = new Map<string, string>();
  private readonly maxRemotePeers: number;
  private readonly networkInterfaces: readonly NetworkInterfaceDescriptor[];
  private readonly networkPreference: RtcNetworkPreference;
  private videoParameterUpdate: Promise<void> = Promise.resolve();
  private joinedRoomId?: string;

  constructor(
    private readonly localPeerId: string,
    private readonly iceServers: RTCIceServer[],
    private readonly events: TransportEvents,
    options:
      | number
      | readonly NetworkInterfaceDescriptor[]
      | MeshTransportOptions = DEFAULT_MAX_REMOTE_PEERS,
  ) {
    const normalized = normalizeMeshTransportOptions(options);
    this.maxRemotePeers = normalized.maxRemotePeers ?? DEFAULT_MAX_REMOTE_PEERS;
    this.networkInterfaces = normalized.networkInterfaces ?? [];
    this.networkPreference = normalized.networkPreference ?? "auto";
    if (!Number.isInteger(this.maxRemotePeers) || this.maxRemotePeers < 1)
      throw new Error("maxRemotePeers deve ser maior que zero.");
  }

  async join(options: CallTransportJoinOptions): Promise<void> {
    if (options.localPeerId !== this.localPeerId)
      throw new Error("O transporte Mesh foi criado para outro peer local.");
    if (this.joinedRoomId && this.joinedRoomId !== options.roomId) {
      throw new Error("O transporte Mesh já está associado a outra chamada.");
    }
    this.joinedRoomId = options.roomId;
  }

  async leave(): Promise<void> {
    this.joinedRoomId = undefined;
    await this.disconnect();
  }

  connectPeer(peerId: string, initiator: boolean): Promise<void> {
    return this.connect(peerId, initiator);
  }

  disconnectPeer(peerId: string): Promise<void> {
    return this.disconnect(peerId);
  }

  async connect(peerId: string, initiator: boolean): Promise<void> {
    const entry = this.peers.get(peerId) ?? this.createPeer(peerId);
    if (initiator) {
      entry.canNegotiate = true;
      entry.initiator = true;
    }
    if (initiator && this.events.onDataMessage && !entry.dataChannel) {
      this.bindControlDataChannel(
        peerId,
        entry,
        entry.pc.createDataChannel(CONTROL_CHANNEL_LABEL, { ordered: true }),
      );
    }
    if (initiator) {
      entry.needsNegotiation = true;
      await this.negotiateIfNeeded(peerId, entry);
    }
    await this.applyAdaptiveVideoParameters();
  }

  requireMediaAuthorization(): void {
    if (this.peers.size > 0)
      throw new Error(
        "A autorização de mídia precisa ser ativada antes de conectar peers.",
      );
    this.mediaAuthorizationRequired = true;
  }

  async authorizePeerMedia(peerId: string): Promise<void> {
    this.mediaAuthorizedPeers.add(peerId);
    const entry = this.requirePeer(peerId);
    const pendingStreams = this.pendingRemoteStreams.get(peerId);
    if (pendingStreams) {
      this.pendingRemoteStreams.delete(peerId);
      for (const stream of pendingStreams.values()) {
        stream.getTracks().forEach((track) => {
          track.enabled = true;
        });
        this.rememberActiveRemoteStream(peerId, stream);
        this.events.onRemoteStream(peerId, stream);
      }
    }
    for (const { track, stream } of this.localTracks.values()) {
      if (
        !entry.pc.getSenders().some((sender) => sender.track?.id === track.id)
      )
        entry.pc.addTrack(track, stream);
    }
    entry.needsNegotiation = true;
    await this.negotiateIfNeeded(peerId, entry);
    await this.applyAdaptiveVideoParameters();
  }

  revokePeerMedia(peerId: string): void {
    for (const p of this.localTracks.values()) p.activity.delete(peerId);
    this.mediaAuthorizedPeers.delete(peerId);
    this.pendingRemoteStreams.get(peerId)?.forEach((stream) =>
      stream.getTracks().forEach((track) => {
        track.enabled = false;
      }),
    );
    this.pendingRemoteStreams.delete(peerId);
    this.activeRemoteStreams.get(peerId)?.forEach((stream) =>
      stream.getTracks().forEach((track) => {
        track.enabled = false;
      }),
    );
    const entry = this.peers.get(peerId);
    if (entry) {
      for (const sender of entry.pc.getSenders()) {
        if (sender.track) entry.pc.removeTrack(sender);
      }
    }
    void this.applyAdaptiveVideoParameters();
  }

  async acceptOffer(
    peerId: string,
    description: RTCSessionDescriptionInit,
  ): Promise<void> {
    if (description.type !== "offer")
      throw new Error("Descrição WebRTC não é uma offer.");
    await this.acceptDescription(peerId, description);
    await this.applyAdaptiveVideoParameters();
  }

  async acceptAnswer(
    peerId: string,
    description: RTCSessionDescriptionInit,
  ): Promise<void> {
    if (description.type !== "answer")
      throw new Error("Descrição WebRTC não é uma answer.");
    await this.acceptDescription(peerId, description);
    await this.applyAdaptiveVideoParameters();
  }

  async addIceCandidate(
    peerId: string,
    candidate: RTCIceCandidateInit,
  ): Promise<void> {
    const entry = this.peers.get(peerId) ?? this.createPeer(peerId);
    await addOrQueueIceCandidate(entry, candidate);
  }

  async publishTrack(
    track: MediaStreamTrack,
    stream: MediaStream,
    options?: VideoPublicationOptions,
  ): Promise<void> {
    this.localTracks.set(track.id, {
      track,
      stream,
      video: track.kind === "video" ? options : undefined,
      activity: new Map(),
    });
    const negotiations: Promise<void>[] = [];
    for (const [peerId, entry] of this.peers) {
      if (
        this.mediaAuthorizationRequired &&
        !this.mediaAuthorizedPeers.has(peerId)
      )
        continue;
      if (entry.pc.getSenders().some((sender) => sender.track?.id === track.id))
        continue;
      entry.pc.addTrack(track, stream);
      entry.needsNegotiation = true;
      negotiations.push(this.negotiateIfNeeded(peerId, entry));
    }
    await Promise.all(negotiations);
    await this.applyAdaptiveVideoParameters();
  }

  async configurePublishedVideoTrack(
    track: MediaStreamTrack,
    options: VideoPublicationOptions,
  ): Promise<void> {
    if (track.kind !== "video")
      throw new Error(
        "Somente faixas de vídeo aceitam parâmetros de codificação.",
      );
    const published = this.localTracks.get(track.id);
    if (!published)
      throw new Error(`Track publicada não encontrada: ${track.id}`);
    this.localTracks.set(track.id, { ...published, video: options });
    await this.applyAdaptiveVideoParameters();
  }

  async setPeerVideoActive(peerId: string, track: MediaStreamTrack, active: boolean): Promise<void | "deferred"> {
    const publication = this.localTracks.get(track.id);
    if (!publication || publication.track !== track || track.kind !== "video" || !this.peers.has(peerId)) return;
    const intent = { active, pending: true };
    publication.activity.set(peerId, intent);
    // A recreated connection can receive a newer choice before readmission.
    // Keep the intent for authorizePeerMedia without attaching a sender here.
    if (this.mediaAuthorizationRequired && !this.mediaAuthorizedPeers.has(peerId)) return "deferred";
    await this.applyAdaptiveVideoParameters(peerId, track);
    if (intent.pending) return "deferred";
  }

  async unpublishTrack(track: MediaStreamTrack): Promise<void> {
    this.localTracks.delete(track.id);
    const negotiations: Promise<void>[] = [];
    for (const [peerId, entry] of this.peers) {
      const sender = entry.pc
        .getSenders()
        .find((item) => item.track === track || item.track?.id === track.id);
      if (!sender) continue;
      entry.pc.removeTrack(sender);
      entry.needsNegotiation = true;
      negotiations.push(this.negotiateIfNeeded(peerId, entry));
    }
    await Promise.all(negotiations);
    await this.applyAdaptiveVideoParameters();
  }

  async replaceTrack(
    kind: "audio" | "video",
    track: MediaStreamTrack | null,
  ): Promise<void> {
    await Promise.all(
      [...this.peers.values()].map(async ({ pc }) => {
        const sender = pc
          .getTransceivers()
          .find(
            (item) =>
              item.sender.track?.kind === kind ||
              item.receiver.track.kind === kind,
          )?.sender;
        if (sender) await sender.replaceTrack(track);
      }),
    );
  }

  async replacePublishedTrack(
    previousTrack: MediaStreamTrack,
    nextTrack: MediaStreamTrack,
    stream: MediaStream,
  ): Promise<void> {
    if (previousTrack.kind !== nextTrack.kind)
      throw new Error(
        "A track substituta precisa ter o mesmo tipo da track publicada.",
      );
    if (!this.localTracks.has(previousTrack.id))
      throw new Error(`Track publicada não encontrada: ${previousTrack.id}`);

    const senders = [...this.peers].flatMap(([peerId, entry]) => {
      const sender = entry.pc.getSenders().find(item => item.track === previousTrack || item.track?.id === previousTrack.id);
      return sender ? [{peerId, entry, sender}] : [];
    });
    const renegotiate = new Map<string, PeerEntry>();
    const replaced: RTCRtpSender[] = [];
    try {
      for (const {peerId, entry, sender} of senders) {
        try {
          await sender.replaceTrack(nextTrack);
          replaced.push(sender);
        } catch (error) {
          if (error instanceof Error && error.name === "InvalidModificationError" && this.peers.get(peerId) === entry) {
            // A new resolution/FPS can exceed the negotiated codec envelope.
            // Recreate only that receiver after committing the new publication.
            renegotiate.set(peerId, entry);
          } else throw error;
        }
      }
    } catch (error) {
      await Promise.all(
        replaced.map((sender) =>
          sender.replaceTrack(previousTrack).catch(() => undefined),
        ),
      );
      throw error;
    }

    const previousPublication = this.localTracks.get(previousTrack.id);
    this.localTracks.delete(previousTrack.id);
    this.localTracks.set(nextTrack.id, {
      track: nextTrack,
      stream,
      video: previousPublication?.video,
      activity: previousPublication?.stream.id === stream.id ? previousPublication.activity : new Map(),
    });
    for (const [peerId, entry] of renegotiate) {
      try {
        await this.recreatePeerForRecovery(peerId, entry, (this.recoveryAttempts.get(peerId) ?? 0) + 1);
      } catch (error) {
        this.events.onNegotiationError?.(peerId, error);
      }
    }
    // Keep the MSID associated with a replaced source accurate for new and
    // existing receivers; screen and camera are distinguished by stream ID.
    if (previousPublication?.stream.id !== stream.id) {
      await Promise.all(
        [...this.peers.entries()].map(async ([peerId, entry]) => {
          const sender = entry.pc
            .getSenders()
            .find((item) => item.track?.id === nextTrack.id);
          if (sender && typeof sender.setStreams === "function") {
            sender.setStreams(stream);
            entry.needsNegotiation = true;
            await this.negotiateIfNeeded(peerId, entry);
          }
        }),
      );
    }
    if (nextTrack.kind === "video") await this.applyAdaptiveVideoParameters();
  }

  sendData(data: string, targetPeerId?: string): number {
    if (encodedMessageSize(data) > MAX_CONTROL_MESSAGE_BYTES)
      throw new Error("Mensagem DataChannel excede 64 KiB.");
    let sent = 0;
    for (const [peerId, entry] of this.peers) {
      if (targetPeerId && peerId !== targetPeerId) continue;
      const channel = entry.dataChannel;
      if (channel?.readyState !== "open") continue;
      if (channel.bufferedAmount > MAX_DATA_BUFFER_BYTES) {
        logger.warn(
          "DataChannel de controle congestionado; mensagem não enviada",
          { peerId, bufferedAmount: channel.bufferedAmount },
        );
        continue;
      }
      channel.send(data);
      sent += 1;
    }
    return sent;
  }

  sendTransferData(
    data: ArrayBuffer | ArrayBufferView,
    targetPeerId?: string,
  ): number {
    const payload = exactArrayBuffer(data);
    if (payload.byteLength > MAX_TRANSFER_FRAME_BYTES)
      throw new Error("Frame do risk.transfer excede o limite permitido.");
    let sent = 0;
    for (const [peerId, entry] of this.peers) {
      if (targetPeerId && peerId !== targetPeerId) continue;
      const channel = entry.transferDataChannel;
      if (channel?.readyState !== "open") continue;
      if (channel.bufferedAmount > TRANSFER_HIGH_WATER_MARK_BYTES) continue;
      channel.send(payload);
      sent += 1;
    }
    return sent;
  }

  getTransferBufferedAmount(peerId: string): number {
    const channel = this.peers.get(peerId)?.transferDataChannel;
    return channel?.readyState === "open"
      ? channel.bufferedAmount
      : Number.POSITIVE_INFINITY;
  }

  isTransferChannelOpen(peerId: string): boolean {
    const channel = this.peers.get(peerId)?.transferDataChannel;
    return channel?.readyState === "open";
  }

  ensureTransferChannel(peerId: string): void {
    const entry = this.requirePeer(peerId);
    if (!this.events.onTransferMessage || entry.transferDataChannel) return;
    if (this.localPeerId > peerId) return;
    this.bindTransferDataChannel(
      peerId,
      entry,
      entry.pc.createDataChannel(TRANSFER_CHANNEL_LABEL, { ordered: true }),
    );
  }

  async waitForTransferBufferedAmountLow(
    peerId: string,
    threshold = TRANSFER_LOW_WATER_MARK_BYTES,
  ): Promise<void> {
    const channel = this.requirePeer(peerId).transferDataChannel;
    if (!channel || channel.readyState !== "open")
      throw new Error(
        `Canal ${TRANSFER_CHANNEL_LABEL} indisponível para ${peerId}.`,
      );
    if (channel.bufferedAmount <= threshold) return;
    channel.bufferedAmountLowThreshold = Math.max(0, threshold);
    await new Promise<void>((resolve, reject) => {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const cleanup = () => {
        if (timeout) clearTimeout(timeout);
        channel.removeEventListener("bufferedamountlow", onLow);
        channel.removeEventListener("close", onClosed);
        channel.removeEventListener("error", onClosed);
      };
      const onLow = () => {
        cleanup();
        resolve();
      };
      const onClosed = () => {
        cleanup();
        reject(
          new Error(
            `Canal ${TRANSFER_CHANNEL_LABEL} foi fechado durante a transferência.`,
          ),
        );
      };
      timeout = setTimeout(() => {
        cleanup();
        reject(
          new Error(
            `Canal ${TRANSFER_CHANNEL_LABEL} permaneceu congestionado por mais de ${TRANSFER_BUFFER_WAIT_TIMEOUT_MS / 1000}s.`,
          ),
        );
      }, TRANSFER_BUFFER_WAIT_TIMEOUT_MS);
      channel.addEventListener("bufferedamountlow", onLow, { once: true });
      channel.addEventListener("close", onClosed, { once: true });
      channel.addEventListener("error", onClosed, { once: true });
    });
  }

  async restartIce(peerId: string): Promise<void> {
    const entry = this.requirePeer(peerId);
    entry.needsIceRestart = true;
    entry.pc.restartIce();
    await this.negotiateIfNeeded(peerId, entry);
  }

  /**
   * Recria somente a conexão de um peer que ficou parcialmente conectado
   * (por exemplo, mídia/ICE ativos mas DataChannel de controle travado).
   */
  async recoverPeer(peerId: string): Promise<void> {
    const entry = this.requirePeer(peerId);
    const attempt = (this.recoveryAttempts.get(peerId) ?? 0) + 1;
    await this.recreatePeerForRecovery(peerId, entry, attempt);
  }

  async disconnect(peerId?: string): Promise<void> {
    const ids = peerId ? [peerId] : [...this.peers.keys()];
    ids.forEach((id) => {
      const entry = this.peers.get(id);
      if (!entry) return;
      entry.pc.onicecandidate = null;
      entry.pc.ontrack = null;
      entry.pc.onnegotiationneeded = null;
      entry.pc.onconnectionstatechange = null;
      entry.pendingIceCandidates.length = 0;
      entry.dataChannel?.close();
      entry.transferDataChannel?.close();
      entry.pc.close();
      this.peers.delete(id);
      for (const p of this.localTracks.values()) p.activity.delete(id);
      this.mediaAuthorizedPeers.delete(id);
      const pendingStreams = this.pendingRemoteStreams.get(id);
      pendingStreams?.forEach((stream) =>
        stream.getTracks().forEach((track) => {
          track.enabled = false;
        }),
      );
      this.pendingRemoteStreams.delete(id);
      this.activeRemoteStreams.delete(id);
      this.previousOutboundBytes.delete(id);
      this.previousConnectionPaths.delete(id);
      const timer = this.recoveryTimers.get(id);
      if (timer) clearTimeout(timer);
      this.recoveryTimers.delete(id);
      this.recoveryAttempts.delete(id);
      this.clearHandshakeWatchdog(id);
    });
    await this.applyAdaptiveVideoParameters();
  }

  getDiagnostics(): PeerConnectionDiagnostics[] {
    return [...this.peers].map(([peerId, entry]) => ({
      peerId,
      connectionState: entry.pc.connectionState,
      iceConnectionState: entry.pc.iceConnectionState,
      signalingState: entry.pc.signalingState,
      pendingIceCandidates: entry.pendingIceCandidates.length,
      dataChannelState: entry.dataChannel?.readyState ?? "unavailable",
      transferDataChannelState:
        entry.transferDataChannel?.readyState ?? "unavailable",
      selectedConnectionPath: classifySelectedConnectionPath(undefined),
    }));
  }

  async collectDiagnostics(): Promise<PeerConnectionDiagnostics[]> {
    return Promise.all(
      [...this.peers].map(async ([peerId, entry]) => {
        const base = this.getDiagnostics().find(
          (item) => item.peerId === peerId,
        )!;
        const reports = await entry.pc.getStats();
        const summary = summarizePeerStats(
          reports,
          this.previousOutboundBytes.get(peerId),
          this.networkInterfaces,
        );
        if (summary.outboundSample)
          this.previousOutboundBytes.set(peerId, summary.outboundSample);
        const pathSignature = connectionPathSignature(
          summary.selectedConnectionPath,
        );
        if (this.previousConnectionPaths.get(peerId) !== pathSignature) {
          this.previousConnectionPaths.set(peerId, pathSignature);
          logger.info("[rtc] selected connection path", {
            peerId,
            kind: summary.selectedConnectionPath.kind,
            provider: summary.selectedConnectionPath.provider,
            protocol: summary.selectedConnectionPath.protocol,
          });
        }
        const { outboundSample: _outboundSample, ...diagnostics } = summary;
        return { ...base, ...diagnostics };
      }),
    );
  }

  private createPeer(peerId: string): PeerEntry {
    const existing = this.peers.get(peerId);
    if (existing) return existing;
    if (this.peers.size >= this.maxRemotePeers) {
      throw new Error(
        `Sala cheia: este cliente aceita no máximo ${this.maxRemotePeers + 1} participantes no Mesh.`,
      );
    }
    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
      iceTransportPolicy: "all",
    });
    const entry = createMeshPeerEntry(pc);
    this.peers.set(peerId, entry);
    if (
      !this.mediaAuthorizationRequired ||
      this.mediaAuthorizedPeers.has(peerId)
    )
      this.localTracks.forEach(({ track, stream }) =>
        pc.addTrack(track, stream),
      );
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate || this.peers.get(peerId) !== entry) return;
      const prepared = prepareLocalIceCandidate(
        candidate.toJSON() as IceCandidatePayload,
        this.networkPreference,
        this.networkInterfaces,
      );
      if (!prepared) {
        logger.info(
          "[rtc] VPN candidate skipped by direct-internet preference",
          { peerId },
        );
        return;
      }
      void Promise.resolve(this.events.sendIce(peerId, prepared)).catch(
        (error) =>
          logger.warn("ICE signaling failed", { peerId, error: String(error) }),
      );
    };
    pc.ontrack = ({ streams }) => {
      const stream = streams[0];
      if (!stream || this.peers.get(peerId) !== entry) return;
      if (
        !this.mediaAuthorizationRequired ||
        this.mediaAuthorizedPeers.has(peerId)
      ) {
        this.rememberActiveRemoteStream(peerId, stream);
        this.events.onRemoteStream(peerId, stream);
        return;
      }
      // Mídia recebida de um peer ainda não autenticado nunca chega à UI nem ao
      // mixer. Desabilitar as tracks também impede reprodução acidental enquanto
      // a prova bilateral percorre o DataChannel de controle.
      stream.getTracks().forEach((track) => {
        track.enabled = false;
      });
      const pending =
        this.pendingRemoteStreams.get(peerId) ?? new Map<string, MediaStream>();
      pending.set(stream.id, stream);
      this.pendingRemoteStreams.set(peerId, pending);
    };
    pc.ondatachannel = ({ channel }) => {
      if (this.peers.get(peerId) !== entry) {
        channel.close();
        return;
      }
      if (channel.label === TRANSFER_CHANNEL_LABEL)
        this.bindTransferDataChannel(peerId, entry, channel);
      else if (
        channel.label === CONTROL_CHANNEL_LABEL ||
        channel.label === "risk.control"
      )
        this.bindControlDataChannel(peerId, entry, channel);
      else channel.close();
    };
    pc.onnegotiationneeded = () => {
      if (this.peers.get(peerId) !== entry) return;
      if (!entry.canNegotiate) {
        entry.needsNegotiation = true;
        return;
      }
      if (entry.makingOffer || entry.pc.signalingState !== "stable") {
        entry.needsNegotiation = true;
        return;
      }
      entry.needsNegotiation = true;
      void this.negotiateIfNeeded(peerId, entry).catch((error) => {
        if (this.peers.get(peerId) !== entry) return;
        logger.warn("WebRTC negotiationneeded failed", {
          peerId,
          error: String(error),
        });
        this.events.onNegotiationError?.(peerId, error);
      });
    };
    pc.onconnectionstatechange = () => {
      if (this.peers.get(peerId) !== entry) return;
      this.events.onConnectionState(peerId, pc.connectionState);
      if (pc.connectionState === "connected") this.clearPeerRecovery(peerId);
      if (
        pc.connectionState === "disconnected" ||
        pc.connectionState === "failed"
      ) {
        this.clearHandshakeWatchdog(peerId);
        this.schedulePeerRecovery(
          peerId,
          entry,
          pc.connectionState === "failed" ? 0 : DISCONNECTED_RECOVERY_DELAY_MS,
        );
      } else {
        this.watchHandshake(peerId, entry);
      }
    };
    this.watchHandshake(peerId, entry);
    return entry;
  }

  private isPeerReady(entry: PeerEntry): boolean {
    return entry.pc.connectionState === "connected" &&
      (!this.events.onDataMessage || entry.dataChannel?.readyState === "open");
  }

  private clearHandshakeWatchdog(peerId: string): void {
    const timer = this.handshakeTimers.get(peerId);
    if (timer) clearTimeout(timer);
    this.handshakeTimers.delete(peerId);
  }

  private watchHandshake(peerId: string, entry: PeerEntry): void {
    if (this.peers.get(peerId) !== entry) return;
    if (entry.pc.connectionState === "closed") {
      // Intentional disposal removes this entry and cancels its timers. Native
      // close() may only notify us through SCTP's close, so observe that too.
      this.clearHandshakeWatchdog(peerId);
      this.schedulePeerRecovery(peerId, entry, 0);
      return;
    }
    if (this.isPeerReady(entry)) {
      this.clearHandshakeWatchdog(peerId);
      this.recoveryAttempts.delete(peerId);
      return;
    }
    // Only one side repairs the pair. A stalled initial ICE/DTLS/SCTP handshake
    // may never emit 'failed'; give relay gathering time before replacing it.
    if (this.localPeerId >= peerId ||
      this.recoveryTimers.has(peerId) || this.handshakeTimers.has(peerId)) return;
    const attempts = this.recoveryAttempts.get(peerId) ?? 0;
    const delay = Math.min(MAX_HANDSHAKE_TIMEOUT_MS, HANDSHAKE_TIMEOUT_MS * 2 ** Math.min(attempts, 2));
    const timer = setTimeout(() => {
      this.handshakeTimers.delete(peerId);
      if (this.peers.get(peerId) !== entry || this.isPeerReady(entry) ||
        entry.pc.connectionState === "closed" || this.recoveryTimers.has(peerId)) return;
      void this.recreatePeerForRecovery(peerId, entry, attempts + 1).catch(error => {
        logger.warn("WebRTC handshake recovery failed", { peerId, error: String(error) });
        const current = this.peers.get(peerId);
        if (current) this.watchHandshake(peerId, current);
      });
    }, delay);
    // Node diagnostics must not stay alive just because a browser watchdog exists.
    (timer as unknown as { unref?: () => void }).unref?.();
    this.handshakeTimers.set(peerId, timer);
  }

  private schedulePeerRecovery(
    peerId: string,
    entry: PeerEntry,
    delayMs: number,
  ): void {
    // Elect one side for ICE restart. A closed local PC cannot answer a remote
    // restart, so either side must replace its own closed entry.
    if (
      (this.localPeerId >= peerId && entry.pc.connectionState !== "closed") ||
      this.peers.get(peerId) !== entry ||
      entry.pc.connectionState === "connected" ||
      this.recoveryTimers.has(peerId)
    )
      return;
    const timer = setTimeout(() => {
      this.recoveryTimers.delete(peerId);
      void this.recoverPeerConnection(peerId, entry).finally(() => {
        const current = this.peers.get(peerId);
        if (
          !current ||
          current.pc.connectionState === "connected" ||
          current.pc.connectionState === "closed"
        )
          return;
        const attempts = this.recoveryAttempts.get(peerId) ?? 0;
        const retryDelay = Math.min(
          MAX_RECOVERY_DELAY_MS,
          2_000 * 2 ** Math.min(attempts, 4),
        );
        this.schedulePeerRecovery(peerId, current, retryDelay);
      });
    }, delayMs);
    this.recoveryTimers.set(peerId, timer);
  }

  private async recoverPeerConnection(
    peerId: string,
    observedEntry: PeerEntry,
  ): Promise<void> {
    const entry = this.peers.get(peerId);
    if (
      !entry ||
      entry !== observedEntry ||
      entry.pc.connectionState === "connected"
    )
      return;
    const attempt = (this.recoveryAttempts.get(peerId) ?? 0) + 1;
    this.recoveryAttempts.set(peerId, attempt);
    try {
      if (entry.pc.connectionState === "closed" || attempt % RECREATE_PEER_EVERY_ATTEMPTS === 0) {
        await this.recreatePeerForRecovery(peerId, entry, attempt);
      } else {
        await this.restartIce(peerId);
      }
    } catch (error) {
      logger.warn("WebRTC automatic recovery attempt failed", {
        peerId,
        attempt,
        error: String(error),
      });
    }
  }

  private async recreatePeerForRecovery(
    peerId: string,
    entry: PeerEntry,
    attempt: number,
  ): Promise<void> {
    if (this.peers.get(peerId) !== entry) return;
    logger.warn("Recreating stalled WebRTC peer for recovery", {
      peerId,
      attempt,
    });
    const hadTransferChannel = Boolean(entry.transferDataChannel);
    this.disposePeerEntry(peerId, entry, true);
    this.recoveryAttempts.set(peerId, attempt);
    const replacement = this.createPeer(peerId);
    replacement.initiator = true;
    replacement.canNegotiate = true;
    if (this.events.onDataMessage && !replacement.dataChannel) {
      this.bindControlDataChannel(
        peerId,
        replacement,
        replacement.pc.createDataChannel(CONTROL_CHANNEL_LABEL, {
          ordered: true,
        }),
      );
    }
    if (
      hadTransferChannel &&
      this.events.onTransferMessage &&
      !replacement.transferDataChannel
    ) {
      this.bindTransferDataChannel(
        peerId,
        replacement,
        replacement.pc.createDataChannel(TRANSFER_CHANNEL_LABEL, {
          ordered: true,
        }),
      );
    }
    this.events.onPeerReset?.(peerId);
    replacement.needsIceRestart = true;
    replacement.pc.restartIce();
    await this.negotiateIfNeeded(peerId, replacement);
    await this.applyAdaptiveVideoParameters();
  }

  private clearPeerRecovery(peerId: string): void {
    const timer = this.recoveryTimers.get(peerId);
    if (timer) clearTimeout(timer);
    this.recoveryTimers.delete(peerId);
    const entry = this.peers.get(peerId);
    if (!entry || this.isPeerReady(entry)) this.recoveryAttempts.delete(peerId);
  }

  private applyAdaptiveVideoParameters(peerId?: string, track?: MediaStreamTrack): Promise<void> {
    const operation = this.videoParameterUpdate.then(() =>
      this.applyAdaptiveVideoParametersNow(peerId, track),
    );
    this.videoParameterUpdate = operation.catch(() => undefined);
    return operation;
  }

  private async applyAdaptiveVideoParametersNow(targetPeer?: string, targetTrack?: MediaStreamTrack): Promise<void> {
    const activePeers = Math.max(
      1,
      this.mediaAuthorizationRequired
        ? this.mediaAuthorizedPeers.size
        : this.peers.size,
    );
    const screenPublished = [...this.localTracks.values()].some(
      ({ track, video }) =>
        track.kind === "video" && video?.source === "screen",
    );
    await Promise.all(
      [...this.peers].flatMap(([peerId, { pc, makingOffer }]) =>
        // Chromium can keep setParameters pending until the current SDP exchange
        // completes. Awaiting it here would block the caller's signal queue,
        // including the remote answer needed to complete that exchange. The
        // publication keeps its requested policy and acceptOffer/acceptAnswer
        // reapply it after signaling stabilizes.
        (targetPeer && peerId !== targetPeer) || makingOffer || pc.signalingState !== "stable" ? [] : pc
          .getSenders()
          .filter((sender) => sender.track?.kind === "video" && (!targetTrack || sender.track === targetTrack))
          .map(async (sender) => {
            const track = sender.track;
            if (!track) return;
            const publication = this.localTracks.get(track.id);
            const intent = publication?.activity.get(peerId);
            const currentIntent = () => this.peers.get(peerId)?.pc === pc &&
              this.localTracks.get(track.id)?.track === track &&
              this.localTracks.get(track.id)?.activity.get(peerId) === intent;
            const finishActivity = (applied: boolean) => {
              if (!intent?.pending || !currentIntent()) return;
              intent.pending = !applied;
              if (!targetTrack && publication?.video) this.events.onVideoActivityResult?.(
                peerId, publication.video.source, publication.stream.id, intent.active, applied,
              );
            };
            const capture =
              typeof track.getSettings === "function"
                ? track.getSettings()
                : {};
            const policy = resolveVideoSenderPolicy(
              publication?.video,
              activePeers,
              capture,
              screenPublished,
            );
            try {
              const parameters = sender.getParameters();
              const previousPolicy = videoParameterPolicy(parameters);
              parameters.encodings = parameters.encodings?.length
                ? parameters.encodings
                : [{}];
              const encoding = parameters.encodings[0]!;
              if (intent && parameters.encodings.some(layer => (layer.active !== false) !== intent.active)) intent.pending = true;
              for (const layer of parameters.encodings) layer.active = intent?.active ?? true;
              if (targetTrack) {
                if (previousPolicy !== videoParameterPolicy(parameters))
                  await sender.setParameters(parameters);
                finishActivity(true);
                return;
              }
              encoding.maxBitrate = policy.maxBitrate;
              encoding.priority = policy.priority;
              encoding.networkPriority = policy.priority;
              if (policy.maxFramerate !== undefined)
                encoding.maxFramerate = policy.maxFramerate;
              else delete encoding.maxFramerate;
              if (policy.scaleResolutionDownBy !== undefined)
                encoding.scaleResolutionDownBy = policy.scaleResolutionDownBy;
              else delete encoding.scaleResolutionDownBy;
              parameters.degradationPreference = policy.degradationPreference;
              if (previousPolicy !== videoParameterPolicy(parameters))
                await sender.setParameters(parameters);
              finishActivity(true);
            } catch (error) {
              if (targetTrack) {
                if (currentIntent()) throw error;
                return;
              }
              finishActivity(false);
              logger.warn(
                "Não foi possível aplicar os parâmetros adaptativos de vídeo",
                {
                  trackId: track.id,
                  source: publication?.video?.source ?? "camera",
                  error: String(error),
                },
              );
            }
          }),
      ),
    );
  }

  private bindControlDataChannel(
    peerId: string,
    entry: PeerEntry,
    channel: RTCDataChannel,
  ): void {
    const previous = entry.dataChannel;
    // Both endpoints can create a channel during recovery. Choose the same
    // SCTP stream at both ends so each does not close the other's chosen one.
    if (previous && previous !== channel && previous.readyState !== "closed" &&
        typeof previous.id === "number" && typeof channel.id === "number" && previous.id < channel.id) {
      channel.close();
      return;
    }
    entry.dataChannel = channel;
    if (previous && previous !== channel) previous.close();
    const notifyState = () => {
      // O fechamento de um canal substituído não pode derrubar a autenticação do
      // canal novo. Só a geração atualmente associada ao peer publica seu estado.
      if (this.peers.get(peerId) === entry && entry.dataChannel === channel) {
        this.events.onDataState?.(peerId, channel.readyState);
        this.watchHandshake(peerId, entry);
      }
    };
    channel.onopen = notifyState;
    channel.onclose = notifyState;
    channel.onerror = notifyState;
    channel.onmessage = ({ data }) => {
      if (
        this.peers.get(peerId) === entry && entry.dataChannel === channel &&
        typeof data === "string" &&
        encodedMessageSize(data) <= MAX_CONTROL_MESSAGE_BYTES
      )
        this.events.onDataMessage?.(peerId, data);
    };
  }

  private bindTransferDataChannel(
    peerId: string,
    entry: PeerEntry,
    channel: RTCDataChannel,
  ): void {
    const previous = entry.transferDataChannel;
    if (previous && previous !== channel && previous.readyState !== "closed" &&
        typeof previous.id === "number" && typeof channel.id === "number" && previous.id < channel.id) {
      channel.close();
      return;
    }
    entry.transferDataChannel = channel;
    if (previous && previous !== channel) previous.close();
    channel.binaryType = "arraybuffer";
    channel.bufferedAmountLowThreshold = TRANSFER_LOW_WATER_MARK_BYTES;
    const notifyState = () => {
      if (
        this.peers.get(peerId) === entry &&
        entry.transferDataChannel === channel
      ) {
        this.events.onTransferState?.(peerId, channel.readyState);
      }
    };
    channel.onopen = notifyState;
    channel.onclose = notifyState;
    channel.onerror = notifyState;
    channel.onmessage = ({ data }) => {
      if (data instanceof ArrayBuffer) {
        if (data.byteLength <= MAX_TRANSFER_FRAME_BYTES)
          this.events.onTransferMessage?.(peerId, data);
        return;
      }
      if (data instanceof Blob && data.size <= MAX_TRANSFER_FRAME_BYTES) {
        void data
          .arrayBuffer()
          .then((buffer) => this.events.onTransferMessage?.(peerId, buffer))
          .catch(() => undefined);
      }
    };
  }

  private async acceptDescription(
    peerId: string,
    description: RTCSessionDescriptionInit,
  ): Promise<void> {
    const entry = this.peers.get(peerId) ?? this.createPeer(peerId);
    const operation = entry.descriptionChain.then(async () => {
      if (this.peers.get(peerId) !== entry) return;
      await this.acceptDescriptionNow(peerId, entry, description);
    });
    entry.descriptionChain = operation.catch(() => undefined);
    await operation;
  }

  private async acceptDescriptionNow(
    peerId: string,
    entry: PeerEntry,
    description: RTCSessionDescriptionInit,
  ): Promise<void> {
    const { pc } = entry;
    const readyForOffer =
      !entry.makingOffer &&
      (pc.signalingState === "stable" || entry.settingRemoteAnswer);
    const offerCollision = description.type === "offer" && !readyForOffer;
    const polite = this.localPeerId > peerId;
    entry.ignoreOffer = !polite && offerCollision;
    if (entry.ignoreOffer) return;
    const origin = (sdp?: string) => /^o=\S+\s+(\S+)\s+\S+\s+/m.exec(sdp ?? "")?.[1];
    const previousSession = origin(pc.remoteDescription?.sdp);
    const nextSession = origin(description.sdp);
    if (previousSession && nextSession && previousSession !== nextSession) {
      // A fresh remote RTCPeerConnection has a new SDP session ID. Reusing the
      // old local SCTP association can recover video while leaving control dead.
      // ICE restarts and ordinary renegotiation retain their session ID.
      if (description.type === "offer") await this.resetPeerForRemoteOffer(peerId, entry, description);
      else await this.recreatePeerForRecovery(peerId, entry, (this.recoveryAttempts.get(peerId) ?? 0) + 1);
      return;
    }
    entry.settingRemoteAnswer = description.type === "answer";
    try {
      try {
        if (offerCollision && pc.signalingState !== "stable") {
          await Promise.all([
            pc.setLocalDescription({ type: "rollback" }),
            pc.setRemoteDescription(description),
          ]);
        } else {
          await pc.setRemoteDescription(description);
        }
      } catch (error) {
        if (
          description.type === "offer" &&
          isMLineOrderMismatch(error) &&
          this.peers.get(peerId) === entry
        ) {
          await this.resetPeerForRemoteOffer(peerId, entry, description);
          return;
        }
        if (this.peers.get(peerId) === entry) throw error;
        return;
      }
    } finally {
      entry.settingRemoteAnswer = false;
    }
    await flushPendingIceCandidates(entry);
    if (this.peers.get(peerId) !== entry) return;
    entry.canNegotiate = true;
    if (description.type === "offer") {
      entry.needsNegotiation = false;
      const answer = await pc.createAnswer();
      if (this.peers.get(peerId) !== entry) return;
      await pc.setLocalDescription(answer);
      if (this.peers.get(peerId) === entry && pc.localDescription)
        await this.events.sendAnswer(
          peerId,
          this.prepareLocalDescription(pc.localDescription.toJSON()),
        );
    } else {
      await this.negotiateIfNeeded(peerId, entry);
    }
  }

  private async resetPeerForRemoteOffer(
    peerId: string,
    entry: PeerEntry,
    offer: RTCSessionDescriptionInit,
  ): Promise<void> {
    logger.warn("Resetting one WebRTC peer for a replaced remote SDP session", {
      peerId,
    });
    const initiator = entry.initiator;
    const hadTransferChannel = Boolean(entry.transferDataChannel);
    this.disposePeerEntry(peerId, entry);
    const replacement = this.createPeer(peerId);
    replacement.initiator = initiator;
    replacement.canNegotiate = true;
    if (this.events.onDataMessage && !replacement.dataChannel) {
      this.bindControlDataChannel(
        peerId,
        replacement,
        replacement.pc.createDataChannel(CONTROL_CHANNEL_LABEL, {
          ordered: true,
        }),
      );
    }
    if (
      hadTransferChannel &&
      this.events.onTransferMessage &&
      !replacement.transferDataChannel
    ) {
      this.bindTransferDataChannel(
        peerId,
        replacement,
        replacement.pc.createDataChannel(TRANSFER_CHANNEL_LABEL, {
          ordered: true,
        }),
      );
    }
    this.events.onPeerReset?.(peerId);
    await replacement.pc.setRemoteDescription(offer);
    await flushPendingIceCandidates(replacement);
    if (this.peers.get(peerId) !== replacement) return;
    replacement.needsNegotiation = false;
    const answer = await replacement.pc.createAnswer();
    if (this.peers.get(peerId) !== replacement) return;
    await replacement.pc.setLocalDescription(answer);
    if (this.peers.get(peerId) === replacement && replacement.pc.localDescription)
      await this.events.sendAnswer(
        peerId,
        this.prepareLocalDescription(replacement.pc.localDescription.toJSON()),
      );
  }

  private disposePeerEntry(
    peerId: string,
    entry: PeerEntry,
    preserveRecovery = false,
  ): void {
    if (this.peers.get(peerId) === entry) this.peers.delete(peerId);
    entry.pc.onicecandidate = null;
    entry.pc.ontrack = null;
    entry.pc.onnegotiationneeded = null;
    entry.pc.onconnectionstatechange = null;
    entry.pendingIceCandidates.length = 0;
    entry.dataChannel?.close();
    entry.transferDataChannel?.close();
    entry.pc.close();
    this.mediaAuthorizedPeers.delete(peerId);
    const pendingStreams = this.pendingRemoteStreams.get(peerId);
    pendingStreams?.forEach((stream) =>
      stream.getTracks().forEach((track) => {
        track.enabled = false;
      }),
    );
    this.pendingRemoteStreams.delete(peerId);
    const activeStreams = this.activeRemoteStreams.get(peerId);
    activeStreams?.forEach((stream) =>
      stream.getTracks().forEach((track) => {
        track.enabled = false;
      }),
    );
    this.activeRemoteStreams.delete(peerId);
    this.previousOutboundBytes.delete(peerId);
    this.previousConnectionPaths.delete(peerId);
    const timer = this.recoveryTimers.get(peerId);
    if (timer) clearTimeout(timer);
    this.recoveryTimers.delete(peerId);
    this.clearHandshakeWatchdog(peerId);
    if (!preserveRecovery) this.recoveryAttempts.delete(peerId);
  }

  private requirePeer(peerId: string): PeerEntry {
    const entry = this.peers.get(peerId);
    if (!entry) throw new Error(`Peer desconhecido: ${peerId}`);
    return entry;
  }

  private rememberActiveRemoteStream(
    peerId: string,
    stream: MediaStream,
  ): void {
    const streams =
      this.activeRemoteStreams.get(peerId) ?? new Map<string, MediaStream>();
    streams.set(stream.id, stream);
    this.activeRemoteStreams.set(peerId, streams);
  }

  private async negotiateIfNeeded(
    peerId: string,
    entry: PeerEntry,
  ): Promise<void> {
    if (
      (!entry.needsNegotiation && !entry.needsIceRestart) ||
      this.peers.get(peerId) !== entry ||
      !entry.canNegotiate ||
      entry.makingOffer ||
      entry.pc.signalingState !== "stable"
    )
      return;
    const needsNegotiation = entry.needsNegotiation;
    const needsIceRestart = entry.needsIceRestart;
    entry.needsNegotiation = false;
    entry.needsIceRestart = false;
    try {
      const sent = await this.negotiate(peerId, entry, needsIceRestart);
      if (!sent) {
        entry.needsNegotiation ||= needsNegotiation;
        entry.needsIceRestart ||= needsIceRestart;
      }
    } catch (error) {
      entry.needsNegotiation ||= needsNegotiation;
      entry.needsIceRestart ||= needsIceRestart;
      throw error;
    }
  }

  private async negotiate(
    peerId: string,
    entry: PeerEntry,
    iceRestart = false,
  ): Promise<boolean> {
    if (entry.makingOffer || entry.pc.signalingState !== "stable") {
      return false;
    }
    entry.makingOffer = true;
    try {
      preferH264(entry.pc);
      const offer = await entry.pc.createOffer({ iceRestart });
      if (this.peers.get(peerId) !== entry || entry.pc.signalingState !== "stable") {
        return false;
      }
      await entry.pc.setLocalDescription(offer);
      if (this.peers.get(peerId) !== entry) return false;
      if (entry.pc.localDescription)
        await this.events.sendOffer(
          peerId,
          this.prepareLocalDescription(entry.pc.localDescription.toJSON()),
        );
      return true;
    } catch (error) {
      if (this.peers.get(peerId) !== entry) return false;
      logger.warn("WebRTC renegotiation failed", {
        peerId,
        error: String(error),
      });
      throw error;
    } finally {
      entry.makingOffer = false;
    }
  }

  private prepareLocalDescription(
    description: RTCSessionDescriptionInit,
  ): RTCSessionDescriptionInit {
    return prepareLocalSessionDescription(
      description,
      this.networkPreference,
      this.networkInterfaces,
    );
  }
}

// Compare the browser's current values, not a cached transaction ID: negotiation
// may change them. Skip only writes that would leave all managed fields intact.
function videoParameterPolicy(parameters: RTCRtpSendParameters): string {
  return JSON.stringify([
    parameters.degradationPreference,
    (parameters.encodings ?? []).map(layer => [
      layer.active !== false, layer.maxBitrate, layer.priority,
      layer.networkPriority, layer.maxFramerate, layer.scaleResolutionDownBy,
    ]),
  ]);
}

export function defaultPeerState(): PeerState {
  return { microphone: true, camera: false, screenShare: false };
}

// Nome curto para novos consumidores; o nome anterior continua exportado para
// chat, convites e integrações já existentes.
export { MeshWebRTCTransport as MeshTransport };

function normalizeMeshTransportOptions(
  options:
    | number
    | readonly NetworkInterfaceDescriptor[]
    | MeshTransportOptions,
): MeshTransportOptions {
  if (typeof options === "number") return { maxRemotePeers: options };
  if (Array.isArray(options))
    return {
      networkInterfaces: options as readonly NetworkInterfaceDescriptor[],
    };
  return options as MeshTransportOptions;
}
