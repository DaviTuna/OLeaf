import { describe, expect, it, vi } from "vitest";
import { MeshWebRTCTransport, type MeshCallTransport, type TransportEvents } from "@risk/rtc";
import { PeerSession } from "./peer-session";
import type { PilotClient, Signal } from "./pilot-client";
import { defaultQuality } from "./quality";

const person = {
  id: "peer-b",
  name: "Amigo",
  initials: "AM",
  color: "gold",
  sharing: true,
  sourceName: "Monitor",
};
const room = { id: "room", members: [person], selfId: undefined as string|undefined };
function fixture(factory?: (id: string, ice: RTCIceServer[], events: TransportEvents) => MeshCallTransport) {
  let state = {
    status: "connected",
    activeRoomId: "room",
    joinedRoomIds: undefined as string[] | undefined,
    rooms: [room],
    iceServers: [{ urls: "stun:example.com" }],
  };
  const changes = new Set<() => void>(),
    signals = new Set<(signal: Signal) => void>();
  const client = {
    identity: { id: "peer-a" },
    getSnapshot: () => state,
    subscribe: (callback: () => void) => {
      changes.add(callback);
      return () => changes.delete(callback);
    },
    onSignal: (callback: (signal: Signal) => void) => {
      signals.add(callback);
      return () => signals.delete(callback);
    },
    request: vi.fn().mockResolvedValue(null),
  };
  const transports: MeshCallTransport[] = [],
    callbacks: TransportEvents[] = [];
  const session = new PeerSession(
    client as unknown as PilotClient,
    (_id, _ice, events) => {
      callbacks.push(events);
      const transport = factory?.(_id, _ice, events) ?? {
        requireMediaAuthorization: vi.fn(),
        sendData: vi.fn().mockReturnValue(1),
        join: vi.fn().mockResolvedValue(undefined),
        leave: vi.fn().mockResolvedValue(undefined),
        connectPeer: vi.fn().mockResolvedValue(undefined),
        disconnectPeer: vi.fn().mockResolvedValue(undefined),
        authorizePeerMedia: vi.fn().mockResolvedValue(undefined),
        setPeerVideoActive: vi.fn().mockResolvedValue(undefined),
        publishTrack: vi.fn().mockResolvedValue(undefined),
        unpublishTrack: vi.fn().mockResolvedValue(undefined),
        replacePublishedTrack: vi.fn().mockResolvedValue(undefined),
        configurePublishedVideoTrack: vi.fn().mockResolvedValue(undefined),
        acceptOffer: vi.fn().mockResolvedValue(undefined),
        acceptAnswer: vi.fn().mockResolvedValue(undefined),
        addIceCandidate: vi.fn().mockResolvedValue(undefined),
        recoverPeer: vi.fn().mockResolvedValue(undefined),
        getDiagnostics: () => [],
        collectDiagnostics: vi.fn().mockResolvedValue([]),
      } as unknown as MeshCallTransport;
      transports.push(transport);
      return transport;
    },
  );
  return {
    client,
    session,
    transports,
    callbacks,
    update: (next: Partial<typeof state>) => {
      state = { ...state, ...next };
      changes.forEach((change) => change());
    },
    signal: (signal: Signal) => signals.forEach((callback) => callback(signal)),
  };
}
const video = (id: string) =>
  ({ id, kind: "video", readyState: "live" }) as MediaStreamTrack;
const stream = (track: MediaStreamTrack) =>
  ({
    id: `stream-${track.id}`,
    getTracks: () => [track],
    getVideoTracks: () => [track],
  }) as unknown as MediaStream;

function receivedVideo(id: string) {
  const track = Object.assign(new EventTarget(), {
    id, kind: "video", readyState: "live", muted: false, enabled: true,
  });
  const audio = Object.assign(new EventTarget(), {
    id: id + "-audio", kind: "audio", readyState: "live", muted: false, enabled: true,
  });
  const received = {
    id,
    getVideoTracks: () => [track],
    getTracks: () => [track, audio],
  } as unknown as MediaStream;
  return { track, audio, stream: received };
}

describe("isolated room media queues", () => {
  it("keeps playing and publishing during suspended signaling while membership is retained", async () => {
    const f = fixture(), remote = receivedVideo("remote-video");
    const local = stream(video("locally-preserved"));
    const member = { ...person, streamId: remote.stream.id };
    const rooms = [{ ...room, members: [member] }];
    f.update({ rooms, joinedRoomIds: [room.id] });
    f.session.start();
    await f.session.setLocalStream(local, "Tela", room.id);
    const [transport] = f.transports;
    f.callbacks[0]!.onRemoteStream(person.id, remote.stream);
    f.update({ status: "reconnecting" });
    await f.session.settled();
    expect(f.session.getSnapshot().shares[0]?.stream).toBe(remote.stream);
    expect(remote.audio.enabled).toBe(true);
    expect(transport!.leave).not.toHaveBeenCalled();
    f.update({ status: "connected" });
    await f.session.settled();
    expect(f.transports).toEqual([transport]);
    expect(transport!.publishTrack).toHaveBeenCalledOnce();
    f.update({ joinedRoomIds: [] });
    await f.session.settled();
    expect(f.session.getSnapshot().shares).toEqual([]);
    expect(transport!.leave).toHaveBeenCalledOnce();
    f.update({ joinedRoomIds: [room.id] });
    await f.session.settled();
    expect(f.transports).toHaveLength(2);
    expect(f.transports[1]!.publishTrack).not.toHaveBeenCalled();
    f.session.close();
  });

  it("keeps replacement video and audio after multiple retries of the same peer", async () => {
    const f = fixture(), original = receivedVideo("screen"), restored = receivedVideo("screen");
    const unaffected = receivedVideo("other");
    const other = { ...person, id: "peer-c", streamId: unaffected.stream.id };
    f.update({ rooms: [{ ...room, members: [{ ...person, streamId: original.stream.id }, other] }] });
    f.session.start();
    await f.session.settled();
    const [events] = f.callbacks;
    events!.onRemoteStream(person.id, original.stream);
    events!.onRemoteStream(other.id, unaffected.stream);
    const [transport] = f.transports;
    vi.mocked(transport!.recoverPeer)
      .mockImplementationOnce(async id => {
        events!.onPeerReset?.(id);
        events!.onRemoteStream(id, restored.stream);
      })
      .mockImplementationOnce(async id => {
        events!.onPeerReset?.(id);
      });
    await Promise.all([f.session.retry(room.id, person.id), f.session.retry(room.id, person.id)]);
    await f.session.settled();
    expect(f.session.getSnapshot().shares.map(share => share.stream)).toEqual([restored.stream, unaffected.stream]);
    expect(restored.audio.enabled && unaffected.audio.enabled).toBe(true);
    f.session.close();
  });

  it("repairs an advertised video that never arrived while preserving the other participant's media", async () => {
    vi.useFakeTimers();
    const f = fixture(), restored = receivedVideo("missing"), unaffected = receivedVideo("other");
    const other = { ...person, id: "peer-c", streamId: unaffected.stream.id };
    try {
      f.update({ rooms: [{ ...room, members: [{ ...person, streamId: restored.stream.id }, other] }] });
      f.session.start();
      await f.session.settled();
      const [events] = f.callbacks;
      const [transport] = f.transports;
      events!.onRemoteStream(other.id, unaffected.stream);
      events!.onConnectionState(other.id, "connected");
      events!.onConnectionState(person.id, "connected");
      vi.mocked(transport!.recoverPeer).mockImplementation(async id => {
        events!.onPeerReset?.(id);
        if (id === person.id) events!.onRemoteStream(id, restored.stream);
      });
      await vi.advanceTimersByTimeAsync(1000);
      expect(f.session.getSnapshot().shares.map(share => share.stream)).toEqual([unaffected.stream]);
      await vi.advanceTimersByTimeAsync(12_000);
      await f.session.settled();
      expect(f.session.getSnapshot().shares.map(share => share.stream)).toEqual([restored.stream, unaffected.stream]);
      expect(restored.audio.enabled && unaffected.audio.enabled).toBe(true);
    } finally {
      f.session.close();
      vi.useRealTimers();
    }
  });

  it.each(["watching stopped", "source stopped", "room left"] as const)(
    "does not restart missing video when %s",
    async reason => {
      vi.useFakeTimers();
      const f = fixture(), remote = receivedVideo("stopped");
      const member = { ...person, streamId: remote.stream.id };
      try {
        f.update({ rooms: [{ ...room, members: [member] }] });
        f.session.start();
        await f.session.settled();
        const [events] = f.callbacks;
        const [transport] = f.transports;
        events!.onRemoteStream(person.id, remote.stream);
        events!.onConnectionState(person.id, "connected");
        if (reason === "watching stopped") f.session.setWatching("room:peer-b:screen", false);
        remote.track.readyState = "ended";
        remote.track.dispatchEvent(new Event("ended"));
        if (reason === "source stopped")
          f.update({ rooms: [{ ...room, members: [{ ...member, sharing: false }] }] });
        if (reason === "room left") f.update({ joinedRoomIds: [] });
        await f.session.settled();
        await vi.advanceTimersByTimeAsync(15_000);
        expect(f.session.getSnapshot().shares).toEqual([]);
        expect(transport!.recoverPeer).not.toHaveBeenCalled();
        if (reason === "watching stopped") expect(remote.audio.enabled).toBe(false);
      } finally {
        f.session.close();
        vi.useRealTimers();
      }
    },
  );
  it("withdraws a queued recovery when the latest roster says the stream stopped", async () => {
    vi.useFakeTimers();
    const f = fixture(), remote = receivedVideo("other");
    const member = { ...person, streamId: "missing" };
    const other = { ...person, id: "peer-c", streamId: remote.stream.id };
    let finishOffer: (() => void) | undefined;
    try {
      f.update({ rooms: [{ ...room, members: [member, other] }] });
      f.session.start();
      await f.session.settled();
      const [events] = f.callbacks;
      const [transport] = f.transports;
      events!.onRemoteStream(other.id, remote.stream);
      events!.onConnectionState(person.id, "connected");
      let begin!: () => void;
      const offerStarted = new Promise<void>(resolve => { begin = resolve; });
      vi.mocked(transport!.acceptOffer).mockImplementationOnce(() => {
        begin();
        return new Promise<void>(resolve => { finishOffer = resolve; });
      });
      f.signal({ from: person.id, roomId: room.id, kind: "offer", payload: { type: "offer", sdp: "offer" } });
      await offerStarted;
      await vi.advanceTimersByTimeAsync(12_000);
      f.update({ rooms: [{ ...room, members: [{ ...member, sharing: false }, other] }] });
      finishOffer?.();
      await f.session.settled();
      expect(f.session.getSnapshot().shares.map(share => share.stream)).toEqual([remote.stream]);
      expect(remote.audio.enabled).toBe(true);
      expect(transport!.recoverPeer).not.toHaveBeenCalled();
    } finally {
      finishOffer?.();
      f.session.close();
      vi.useRealTimers();
    }
  });

  it.each(["ICE restart in progress", "stale offer completion"] as const)("preserves media around %s", async scenario => {
    class Connection {
      static all: Connection[] = [];
      connectionState = "connected";
      signalingState = "stable";
      localDescription: { toJSON: () => RTCSessionDescriptionInit } | null = null;
      onconnectionstatechange: (() => void) | null = null;
      ontrack: ((event: { streams: MediaStream[] }) => void) | null = null;
      onnegotiationneeded: (() => void) | null = null;
      nextOffer?: () => Promise<RTCSessionDescriptionInit>;
      channel = { readyState: "open", send() {}, close() {} };
      constructor() { Connection.all.push(this); }
      createDataChannel() { return this.channel; }
      getTransceivers() { return []; }
      getSenders() { return []; }
      async createOffer() { return this.nextOffer ? this.nextOffer() : { type: "offer", sdp: "offer" }; }
      async setLocalDescription(description: RTCSessionDescriptionInit) {
        this.localDescription = { toJSON: () => description };
        this.signalingState = "have-local-offer";
      }
      async setRemoteDescription() { this.signalingState = "stable"; }
      restartIce() {}
      close() { this.connectionState = "closed"; }
    }
    vi.useFakeTimers();
    vi.stubGlobal("RTCPeerConnection", Connection);
    const f = fixture((id, ice, events) => new MeshWebRTCTransport(id, ice, events));
    const remote = receivedVideo("continuous");
    try {
      const member = { ...person, streamId: remote.stream.id };
      f.update({ rooms: [{ ...room, members: [member] }] });
      const answer = () => f.signal({
        from: person.id, kind: "answer", roomId: room.id, payload: { type: "answer", sdp: "answer" },
      });
      f.session.start();
      await f.session.settled();
      answer();
      await f.session.settled();
      const original = Connection.all[0]!;
      original.ontrack!({ streams: [remote.stream] });
      if (scenario === "ICE restart in progress") {
        original.connectionState = "failed";
        original.onconnectionstatechange!();
        await vi.advanceTimersByTimeAsync(1_100);
        expect(f.session.getSnapshot().shares[0]?.stream).toBe(remote.stream);
        expect(remote.audio.enabled).toBe(true);
        expect(original.connectionState).toBe("failed");
        answer();
        await f.session.settled();
        original.connectionState = "connected";
        original.onconnectionstatechange!();
        expect(f.session.getSnapshot().shares[0]?.stream).toBe(remote.stream);
      } else {
        const restored = receivedVideo(remote.stream.id);
        let rejectOffer!: (reason: Error) => void;
        original.nextOffer = () => new Promise((_resolve, reject) => { rejectOffer = reject; });
        const lateTrack = original.ontrack!;
        original.onnegotiationneeded!();
        await f.session.retry(room.id, person.id);
        await f.session.settled();
        const replacement = Connection.all[1]!;
        replacement.ontrack!({ streams: [restored.stream] });
        lateTrack({ streams: [remote.stream] });
        rejectOffer(new Error("the retired connection is closed"));
        await vi.advanceTimersByTimeAsync(0);
        expect(f.session.getSnapshot().shares[0]?.stream).toBe(restored.stream);
        expect(restored.audio.enabled).toBe(true);
      }
      expect(f.session.getSnapshot().error).toBe("");
    } finally {
      f.session.close();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
  it.each(["identity","connection epoch"])("rebuilds stale local RTC identity after host handover changes the %s",async change=>{
    const f=fixture();
    const self={...person,id:"peer-a",connectionId:"self-before",sharing:false};
    f.update({rooms:[{...room,selfId:self.id,members:[self,person]}]});
    f.session.start();const local=stream(video("preserved-capture"));await f.session.setLocalStream(local,"Tela",room.id);
    const old=f.transports[0]!;
    const next={...self,...(change==="identity"?{id:"peer-z"}:{connectionId:"self-after"})};
    f.update({rooms:[{...room,selfId:next.id,members:[next,person]}]});await f.session.settled();
    expect(f.transports).toHaveLength(2);expect(old.leave).toHaveBeenCalledOnce();
    expect(f.transports[1]!.join).toHaveBeenCalledWith({roomId:room.id,localPeerId:next.id});
    expect(f.transports[1]!.publishTrack).toHaveBeenCalledWith(local.getVideoTracks()[0],local,expect.anything());
    f.callbacks[0]!.onConnectionState(person.id,"failed");
    expect(f.session.getSnapshot().errorsByRoom?.room??"").toBe("");
    f.session.close();
  });
  it("automatically resynchronizes a failed sharing announcement without resetting healthy media", async () => {
    vi.useFakeTimers();
    const f=fixture();
    try {
      f.session.start();await f.session.settled();
      f.client.request.mockRejectedValueOnce(new Error("temporary signaling failure"));
      const local=stream(video("automatic-sync"));
      await f.session.setLocalStream(local,"Tela",room.id);
      expect(f.session.getSnapshot().errorsByRoom?.room).toContain("sincronizar");
      await vi.advanceTimersByTimeAsync(1000);await f.session.settled();
      expect(f.session.getSnapshot().errorsByRoom?.room).toBe("");
      expect(f.transports[0]!.recoverPeer).not.toHaveBeenCalled();
      expect(f.transports[0]!.publishTrack).toHaveBeenCalledOnce();
    } finally {f.session.close();vi.useRealTimers();}
  });

  it("backs off repeated sync errors and cancels retries on departure",async()=>{
    vi.useFakeTimers();const f=fixture();
    try {
      f.session.start();await f.session.settled();
      f.client.request.mockRejectedValue(new Error("offline"));
      await f.session.setLocalStream(stream(video("backoff")),"Tela",room.id);
      const first=f.client.request.mock.calls.length;
      await vi.advanceTimersByTimeAsync(999);expect(f.client.request).toHaveBeenCalledTimes(first);
      await vi.advanceTimersByTimeAsync(1);await f.session.settled();expect(f.client.request).toHaveBeenCalledTimes(first+1);
      await vi.advanceTimersByTimeAsync(1999);expect(f.client.request).toHaveBeenCalledTimes(first+1);
      await vi.advanceTimersByTimeAsync(1);await f.session.settled();expect(f.client.request).toHaveBeenCalledTimes(first+2);
      f.update({rooms:[],joinedRoomIds:[]});await f.session.settled();
      await vi.advanceTimersByTimeAsync(60_000);expect(f.client.request).toHaveBeenCalledTimes(first+2);
    } finally {f.session.close();vi.useRealTimers();}
  });

  it("automatically retries a failed source replacement with the latest capture",async()=>{
    vi.useFakeTimers();const f=fixture();
    try {
      f.session.start();await f.session.setLocalStream(stream(video("before")),"Before",room.id);
      const t=f.transports[0]!;vi.mocked(t.replacePublishedTrack).mockRejectedValueOnce(new Error("busy sender"));
      const next=stream(video("after"));await f.session.setLocalStream(next,"After",room.id);
      expect(f.session.getSnapshot().errorsByRoom?.room).toContain("sincronizar");
      await vi.advanceTimersByTimeAsync(1000);await f.session.settled();
      expect(t.replacePublishedTrack).toHaveBeenCalledTimes(2);expect(f.session.getSnapshot().errorsByRoom?.room).toBe("");
      expect(t.recoverPeer).not.toHaveBeenCalled();
    } finally {f.session.close();vi.useRealTimers();}
  });
  const second = { ...room, id: "second", members: [{ ...person, id: "peer-c" }] };

  async function holdAdmission() {
    const f = fixture();
    f.session.start();
    await f.session.settled();
    const first = f.transports[0]!;
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const connect = vi.mocked(first.connectPeer);
    connect.mockClear();
    connect.mockImplementationOnce(() => held);
    const added = { ...person, id: "late-peer" };
    f.update({
      rooms: [{ ...room, members: [person, added] }, second],
      joinedRoomIds: [room.id, second.id],
    });
    await vi.waitFor(() => expect(connect).toHaveBeenCalledWith(added.id, false));
    return { ...f, first, added, release };
  }

  it("negotiates and publishes in the healthy room while the first room is admitting a peer", async () => {
    const f = await holdAdmission();
    const barrier = vi.fn();
    const all = f.session.settled().then(barrier);
    try {
      await vi.waitFor(() => expect(f.transports).toHaveLength(2));
      const healthy = f.transports[1]!;
      const payload: RTCSessionDescriptionInit = { type: "offer", sdp: "healthy-room" };
      f.signal({ roomId: second.id, from: "peer-c", kind: "offer", payload });
      await vi.waitFor(() => expect(healthy.acceptOffer).toHaveBeenCalledWith("peer-c", payload));
      const camera = stream(video("isolated-camera"));
      const local = vi.fn();
      void f.session.setCameraStream(camera, second.id).then(local);
      await vi.waitFor(() => expect(local).toHaveBeenCalledOnce());
      expect(healthy.publishTrack).toHaveBeenCalledOnce();
      expect(f.first.publishTrack).not.toHaveBeenCalled();
      expect(barrier).not.toHaveBeenCalled();
    } finally {
      f.release();
      await all;
      f.session.close();
    }
    expect(barrier).toHaveBeenCalledOnce();
  });

  it("preserves offer, answer and ICE order in the same room", async () => {
    const f = fixture();
    f.session.start();
    await f.session.settled();
    const transport = f.transports[0]!;
    let release!: () => void;
    vi.mocked(transport.acceptOffer).mockImplementationOnce(
      () => new Promise<void>(resolve => { release = resolve; }),
    );
    const from = { roomId: room.id, from: person.id };
    f.signal({ ...from, kind: "offer", payload: { type: "offer", sdp: "offer" } });
    f.signal({ ...from, kind: "answer", payload: { type: "answer", sdp: "answer" } });
    f.signal({ ...from, kind: "ice", payload: { candidate: "candidate" } });
    try {
      await vi.waitFor(() => expect(transport.acceptOffer).toHaveBeenCalledOnce());
      expect(transport.acceptAnswer).not.toHaveBeenCalled();
      expect(transport.addIceCandidate).not.toHaveBeenCalled();
    } finally {
      release();
      await f.session.settled();
      f.session.close();
    }
    expect(vi.mocked(transport.acceptAnswer)).toHaveBeenCalledBefore(vi.mocked(transport.addIceCandidate));
  });

  it.each(["leave", "close"])("invalidates queued publication and admission on %s", async action => {
    const f = await holdAdmission();
    try {
      const local = f.session.setLocalStream(stream(video("pending-capture")), "Tela", room.id);
      if (action === "close") f.session.close();
      else f.update({ joinedRoomIds: [second.id], activeRoomId: second.id });
      expect(f.first.leave).toHaveBeenCalledOnce();
      f.release();
      await local;
      await f.session.settled();
      expect(f.first.leave).toHaveBeenCalledOnce();
      expect(f.first.authorizePeerMedia).not.toHaveBeenCalledWith(f.added.id);
      expect(f.first.connectPeer).not.toHaveBeenCalledWith(f.added.id, true);
      expect(f.first.publishTrack).not.toHaveBeenCalled();
      expect(f.client.request).not.toHaveBeenCalledWith("sharing", expect.objectContaining({ roomId: room.id, sharing: true }));
    } finally {
      f.release();
      f.session.close();
    }
  });

  it("reconciles a rejoined room without letting its old queue send SDP", async () => {
    const f = await holdAdmission();
    const old = f.session.settled();
    try {
      const payload: RTCSessionDescriptionInit = { type: "offer", sdp: "old-queue" };
      f.signal({ roomId: room.id, from: person.id, kind: "offer", payload });
      f.update({ rooms: [room, second], joinedRoomIds: [second.id] });
      f.update({ joinedRoomIds: [room.id, second.id] });
      const ready = vi.fn();
      void f.session.settled().then(ready);
      await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
      expect(f.transports).toHaveLength(3);
      expect(f.transports[2]!.join).toHaveBeenCalledWith({ roomId: room.id, localPeerId: "peer-a" });
      f.release();
      await old;
      expect(f.first.acceptOffer).not.toHaveBeenCalled();
      expect(f.transports[2]!.acceptOffer).not.toHaveBeenCalled();
      expect(f.first.authorizePeerMedia).not.toHaveBeenCalledWith(f.added.id);
    } finally {
      f.release();
      f.session.close();
    }
  });

  it("coalesces roster changes waiting behind a publication in the same room", async () => {
    const f = fixture();
    f.update({ rooms: [{ ...room, members: [person, { ...person, id: "peer-a", sharing: false }] }] });
    f.session.start();
    await f.session.settled();
    let announce!: () => void;
    f.client.request.mockImplementationOnce(() => new Promise(resolve => { announce = () => resolve(null); }));
    const started = f.session.setLocalStream(stream(video("capture")), "Tela", room.id);
    try {
      await vi.waitFor(() => expect(f.client.request).toHaveBeenCalledOnce());
      for (let i = 0; i < 10; i++) f.update({});
      announce();
      await started;
      await f.session.settled();
      expect(f.client.request).toHaveBeenCalledTimes(2);
      expect(f.transports[0]!.publishTrack).toHaveBeenCalledOnce();
    } finally {
      announce?.();
      f.session.close();
    }
  });
});

describe("screen-only P2P session", () => {
  it('reannounces the still-live publication when a recovered coordinator lost its media metadata',async()=>{
    const f=fixture(),self={...person,id:'peer-a',sharing:false};
    f.update({rooms:[{...room,members:[person,self]}]});f.session.start();await f.session.settled();
    const capture=stream(video('unchanged'));await f.session.setLocalStream(capture,'Tela',room.id);f.client.request.mockClear();
    f.update({rooms:[{...room,members:[person,self]}]});await f.session.settled();
    expect(f.client.request).toHaveBeenCalledWith('sharing',expect.objectContaining({roomId:'room',streamId:capture.id,sharing:true}));
    expect(f.transports).toHaveLength(1);expect(f.transports[0]?.unpublishTrack).not.toHaveBeenCalled();f.session.close();
  });
  it('negotiates using the authenticated self identity of each independent host',async()=>{
    const f=fixture();
    f.update({rooms:[{...room,selfId:'peer-z',members:[person,{...person,id:'peer-z',sharing:false}]}],iceServers:[]});
    f.session.start();await f.session.settled();
    expect(f.transports[0]?.join).toHaveBeenCalledWith({roomId:'room',localPeerId:'peer-z'});
    expect(f.transports[0]?.connectPeer).not.toHaveBeenCalledWith('peer-z',expect.anything());
    expect(f.transports[0]?.connectPeer).toHaveBeenCalledWith('peer-b',false);
    await f.session.close();
  });
  it("clears a failed admission when that member leaves without recovering healthy peers", async () => {
    const f=fixture();f.session.start();await f.session.settled();
    const transport=f.transports[0]!;
    vi.mocked(transport.authorizePeerMedia).mockRejectedValueOnce(new Error('transient'));
    f.update({rooms:[{...room,members:[person,{...person,id:'peer-c'}]}]});
    await f.session.settled();
    expect(f.session.getSnapshot().errorsByRoom?.[room.id]).toContain('Falha');
    f.update({rooms:[room]});await f.session.settled();
    await f.session.retry(room.id);
    expect(f.session.getSnapshot().errorsByRoom?.[room.id]).toBe('');
    expect(transport.recoverPeer).not.toHaveBeenCalled();
    expect(transport.disconnectPeer).not.toHaveBeenCalledWith(person.id);
    f.session.close();
  });
  it("retries a partially admitted late join on the next roster and preserves the existing connection", async () => {
    const f = fixture();
    f.session.start();
    await f.session.settled();
    const transport = f.transports[0]!;
    vi.mocked(transport.authorizePeerMedia).mockRejectedValueOnce(new Error("transient"));
    f.update({ rooms: [{ ...room, members: [person, { ...person, id: "peer-c" }] }] });
    await f.session.settled();
    f.update({});
    await f.session.settled();
    expect(transport.authorizePeerMedia).toHaveBeenCalledTimes(3);
    expect(transport.connectPeer).toHaveBeenCalledWith("peer-c", true);
    expect(transport.disconnectPeer).not.toHaveBeenCalledWith(person.id);
    f.callbacks[0]!.onNegotiationError?.("peer-c", new Error("signal"));
    await f.session.retry(room.id);
    expect(transport.recoverPeer).toHaveBeenCalledWith("peer-c");
    expect(transport.recoverPeer).not.toHaveBeenCalledWith(person.id);
    vi.mocked(transport.recoverPeer).mockClear();
    await f.session.retry(room.id, person.id);
    expect(transport.recoverPeer).toHaveBeenCalledWith(person.id);
    expect(transport.recoverPeer).not.toHaveBeenCalledWith("peer-c");
    f.session.close();
  });
  it("announces received sources and stops only the chosen receiver across reconnection", async () => {
    const f = fixture();
    const track = Object.assign(new EventTarget(), { id: "v", kind: "video", readyState: "live", muted: false, enabled: true });
    const sound = Object.assign(new EventTarget(), { id: "a", kind: "audio", readyState: "live", muted: false, enabled: true });
    const remote = { id: "remote", getVideoTracks: () => [track], getTracks: () => [track, sound] } as unknown as MediaStream;
    f.session.start();
    await f.session.settled();
    const key = "room:peer-b:screen";
    f.callbacks[0]!.onRemoteStream(person.id, remote);
    expect(f.session.getSnapshot().viewers?.[key]).toEqual(["peer-a"]);
    f.session.setWatching(key, false);
    expect([track.enabled, sound.enabled]).toEqual([false, false]);
    expect(f.session.getSnapshot().viewers?.[key]).toEqual([]);
    f.callbacks[0]!.onRemoteStream(person.id, remote);
    expect(f.session.getSnapshot().stoppedIds).toContain(key);
    const report = () => JSON.parse(vi.mocked(f.transports[0]!.sendData).mock.calls.at(-1)![0]);
    expect(report()).toMatchObject({roomId:room.id, sources:[], stoppedSources:[JSON.stringify([person.id,"screen",remote.id])]});
    track.muted = true;
    track.dispatchEvent(new Event("mute"));
    expect(f.session.getSnapshot().shares.map(s => s.id)).toContain(key);
    f.session.setWatching(key, true);
    expect(report().stoppedSources).toEqual([]);
    expect([track.enabled, sound.enabled]).toEqual([true, true]);
    f.session.close();
  });
  it("accepts explicit stops only for a current local source in this room, and supports old receivers", async () => {
    const f = fixture();
    f.update({rooms:[{...room,members:[person,{...person,id:"peer-c"}]}]});
    f.session.start();
    const screen = stream(video("first")), camera = stream(video("camera")), next = stream(video("second"));
    await f.session.setLocalStream(screen,"Tela",room.id);
    await f.session.setCameraStream(camera,room.id);
    const transport = f.transports[0]!, events = f.callbacks[0]!;
    const key = (s: MediaStream) => JSON.stringify(["peer-a","screen",s.id]);
    const message = (id: string, data: object) => events.onDataMessage?.(id,JSON.stringify({type:"oleaf-viewing-v1", sources:[], ...data}));
    const stop = {roomId:room.id, stoppedSources:[key(screen)]};
    message(person.id, {});
    message("outsider", stop);
    message(person.id, {...stop,roomId:"other-room"});
    message(person.id, {...stop,stoppedSources:[key(next)]});
    message(person.id, {...stop,stoppedSources:[key(screen),"malformed"]});
    await f.session.settled();
    expect(transport.setPeerVideoActive).not.toHaveBeenCalled();
    message(person.id, stop);
    await f.session.settled();
    expect(transport.setPeerVideoActive).toHaveBeenCalledExactlyOnceWith(person.id,screen.getVideoTracks()[0],false);
    vi.mocked(transport.setPeerVideoActive).mockRejectedValueOnce(new Error("sender busy"));
    message(person.id, {roomId:room.id,stoppedSources:[]});
    await f.session.settled();
    const calls = vi.mocked(transport.setPeerVideoActive).mock.calls.length;
    message(person.id, {roomId:room.id,stoppedSources:[]});
    await f.session.settled();
    expect(transport.setPeerVideoActive).toHaveBeenCalledTimes(calls + 1);
    expect(transport.setPeerVideoActive).toHaveBeenLastCalledWith(person.id,screen.getVideoTracks()[0],true);
    await f.session.setLocalStream(null,"",room.id);
    await f.session.setLocalStream(next,"Nova tela",room.id);
    vi.mocked(transport.setPeerVideoActive).mockClear();
    message(person.id, stop);
    await f.session.settled();
    expect(transport.setPeerVideoActive).not.toHaveBeenCalled();
    message(person.id, {roomId:room.id,stoppedSources:[key(next)]});
    await f.session.settled();
    expect(transport.setPeerVideoActive).toHaveBeenCalledExactlyOnceWith(person.id,next.getVideoTracks()[0],false);
    events.onPeerReset?.(person.id);
    await f.session.settled();
    expect(transport.authorizePeerMedia).toHaveBeenLastCalledWith(person.id);
    f.session.close();
  });
  it("counts a known viewer once for the exact local publication and clears disconnected reports", async () => {
    const f = fixture(), local = stream(video("test"));
    f.session.start();
    await f.session.setLocalStream(local, "Minha tela", room.id);
    const report = JSON.stringify({type: "oleaf-viewing-v1", sources: [JSON.stringify(["peer-a", "screen", local.id])]});
    const events = f.callbacks[0]!;
    events.onDataMessage?.("outsider", report);
    expect(f.session.getSnapshot().viewers?.["room:local-screen"]).toEqual([]);
    events.onDataMessage?.(person.id, report);
    events.onDataMessage?.(person.id, report);
    expect(f.session.getSnapshot().viewers?.["room:local-screen"]).toEqual([person.id]);
    events.onDataState?.(person.id, "closed");
    expect(f.session.getSnapshot().viewers?.["room:local-screen"]).toEqual([]);
    f.session.close();
  });
  it("keeps the exact advertised live stream playable if Chromium leaves muted true during recovery", async () => {
    const f=fixture();
    const t=Object.assign(new EventTarget(), {kind:"video",readyState:"live",muted:true,enabled:true});
    const remote={id:"recovering",getTracks:()=>[t],getVideoTracks:()=>[t]} as unknown as MediaStream;
    f.update({rooms:[{...room,members:[{...person,streamId:remote.id}]}]} as unknown as Parameters<typeof f.update>[0]);
    f.session.start();
    await f.session.settled();
    f.callbacks[0]!.onRemoteStream(person.id,remote);
    expect(f.session.getSnapshot().shares.map(s=>s.stream)).toEqual([remote]);
    f.session.close();
  });
  it("retains a requested stop through control loss, ICE recovery and a legacy receipt", async () => {
    const f=fixture(), screen=stream(video("s")), key=JSON.stringify(["peer-a","screen",screen.id]);
    f.session.start();
    await f.session.setLocalStream(screen,"Tela",room.id);
    const events=f.callbacks[0]!, transport=f.transports[0]!;
    events.onDataMessage?.(person.id,JSON.stringify({type:"oleaf-viewing-v1",sources:[],roomId:room.id,stoppedSources:[key]}));
    await f.session.settled();
    events.onDataState?.(person.id,"closed");
    events.onConnectionState(person.id,"disconnected");
    events.onConnectionState(person.id,"connected");
    events.onDataMessage?.(person.id,JSON.stringify({type:"oleaf-viewing-v1",sources:[]}));
    await f.session.settled();
    expect(transport.setPeerVideoActive).toHaveBeenCalledExactlyOnceWith(person.id,screen.getVideoTracks()[0],false);
    await f.session.retry(room.id);
    expect(transport.recoverPeer).toHaveBeenCalledExactlyOnceWith(person.id);
    events.onDataState?.(person.id,"open");
    vi.mocked(transport.recoverPeer).mockClear();
    await f.session.retry(room.id);
    expect(transport.recoverPeer).not.toHaveBeenCalled();
    f.session.close();
  });
  it("retries a rejected resume from the room action without resetting the healthy peer", async () => {
    const f=fixture(), screen=stream(video("s")), key=JSON.stringify(["peer-a","screen",screen.id]);
    f.session.start(); await f.session.setLocalStream(screen,"Tela",room.id);
    const events=f.callbacks[0]!, transport=f.transports[0]!;
    const send=(stoppedSources:string[])=>events.onDataMessage?.(person.id,JSON.stringify({
      type:"oleaf-viewing-v1",sources:[],roomId:room.id,stoppedSources}));
    send([key]); await f.session.settled();
    vi.mocked(transport.setPeerVideoActive).mockRejectedValueOnce(new Error("native sender busy"));
    send([]); await f.session.settled();
    expect(f.session.getSnapshot().errorsByRoom?.room).toContain("envio de vídeo");
    vi.mocked(transport.setPeerVideoActive).mockClear();
    await f.session.retry(room.id);
    expect(transport.setPeerVideoActive).toHaveBeenCalledExactlyOnceWith(person.id,screen.getVideoTracks()[0],true);
    expect(transport.recoverPeer).not.toHaveBeenCalled();
    expect(f.session.getSnapshot().errorsByRoom?.room).toBe("");
    f.session.close();
  });
  it("repairs a resume rejected after SDP stabilizes through the room action and the real Mesh", async () => {
    class Connection {
      static all: Connection[] = [];
      signalingState = "stable";
      connectionState = "connected";
      localDescription: {toJSON:()=>RTCSessionDescriptionInit} | null = null;
      failNext = false;
      writes = 0;
      active = true;
      sender?: ReturnType<Connection["addTrack"]>;
      constructor() { Connection.all.push(this); }
      createDataChannel() { return {readyState:"connecting",close:()=>{}}; }
      getTransceivers() { return []; }
      addTrack(track: MediaStreamTrack): {track:MediaStreamTrack; getParameters:()=>object; setParameters:(value:RTCRtpSendParameters)=>Promise<void>} {
        return this.sender={track,getParameters:()=>({encodings:[{active:this.active}]}),setParameters:async value=>{
          this.writes++;
          if (this.failNext) {this.failNext=false; throw new Error("busy sender");}
          this.active=value.encodings[0]!.active!==false;
        }};
      }
      getSenders() { return this.sender?[this.sender]:[]; }
      async createOffer() { return {type:"offer",sdp:"offer"}; }
      async setLocalDescription(d:RTCSessionDescriptionInit) {
        this.localDescription={toJSON:()=>d};
        this.signalingState="have-local-offer";
      }
      async setRemoteDescription() { this.signalingState="stable"; }
      close() {}
    }
    vi.stubGlobal("RTCPeerConnection",Connection);
    const f=fixture((id,ice,events)=>new MeshWebRTCTransport(id,ice,events));
    try {
      f.update({rooms:[{...room,members:[person,{...person,id:"peer-c"}]}]});
      const screen=stream(video("screen"));
      f.session.start(); await f.session.setLocalStream(screen,"Tela",room.id);
      const answer=(id:string)=>f.signal({from:id,kind:"answer",roomId:room.id,payload:{type:"answer",sdp:"answer"}});
      // Complete the initial data-channel and publication offers for both peers.
      for (const id of [person.id,"peer-c"]) {
        answer(id); await f.session.settled(); answer(id); await f.session.settled();
      }
      const [b,c]=Connection.all;
      const receipt=(pause:boolean)=>f.callbacks[0]!.onDataMessage?.(person.id,JSON.stringify({
        type:"oleaf-viewing-v1",roomId:room.id,sources:[],
        stoppedSources:pause?[JSON.stringify(["peer-a","screen",screen.id])]:[],
      }));
      receipt(true); await f.session.settled();
      expect(b!.active).toBe(false);
      const before=b!.writes;
      b!.signalingState="have-local-offer";
      receipt(false); await f.session.settled();
      expect(b!.writes).toBe(before);
      b!.failNext=true;
      answer(person.id); await f.session.settled();
      expect(b!.active).toBe(false);
      expect(f.session.getSnapshot().errorsByRoom?.room).toContain("envio de vídeo");
      const healthyWrites=c!.writes;
      await f.session.retry(room.id);
      expect([b!.active,c!.active]).toEqual([true,true]);
      expect(c!.writes).toBe(healthyWrites);
      expect(Connection.all).toHaveLength(2);
      expect(f.session.getSnapshot().errorsByRoom?.room).toBe("");
    } finally {
      f.session.close();
      vi.unstubAllGlobals();
    }
  });
  it.each(["source","member","local epoch"])("clears a deferred activity error when its %s leaves",async removal=>{
    const f=fixture(), screen=stream(video("s")), key=JSON.stringify(["peer-a","screen",screen.id]);
    f.session.start(); await f.session.setLocalStream(screen,"Tela",room.id);
    const events=f.callbacks[0]!, transport=f.transports[0]!;
    vi.mocked(transport.setPeerVideoActive).mockResolvedValueOnce("deferred");
    events.onDataMessage?.(person.id,JSON.stringify({type:"oleaf-viewing-v1",roomId:room.id,sources:[],stoppedSources:[key]}));
    await f.session.settled();
    const fail=()=>events.onVideoActivityResult?.(person.id,"screen",screen.id,false,false);
    fail();
    expect(f.session.getSnapshot().errorsByRoom?.room).toContain("envio de vídeo");
    if (removal==="source") await f.session.setLocalStream(null,"",room.id);
    else if(removal==="member") {f.update({rooms:[{...room,members:[]}]});await f.session.settled();}
    else {
      const nextSelf={...person,id:"peer-a",connectionId:"next-local-epoch",sharing:false};
      f.update({rooms:[{...room,members:[person,nextSelf]}]});await f.session.settled();
    }
    fail();
    expect(f.session.getSnapshot().errorsByRoom?.room).toBe("");
    if(removal==="local epoch") {
      await f.session.retry(room.id);
      expect(f.transports).toHaveLength(2);
      expect(f.transports[1]!.publishTrack).toHaveBeenCalledWith(screen.getVideoTracks()[0],screen,expect.anything());
      expect(f.session.getSnapshot().errorsByRoom?.room).toBe("");
    }
    f.session.close();
  });
  it.each([true,false])("applies a receipt arriving during replacement to the replacement track (pause %s)",async pause=>{
    const f=fixture(), screen=stream(video("old")), next=stream(video("new"));
    const key=JSON.stringify(["peer-a","screen",screen.id]);
    f.session.start(); await f.session.setLocalStream(screen,"Tela",room.id);
    const transport=f.transports[0]!, events=f.callbacks[0]!;
    const send=(stop:boolean)=>events.onDataMessage?.(person.id,JSON.stringify({type:"oleaf-viewing-v1",
      sources:[],roomId:room.id,stoppedSources:stop?[key]:[]}));
    if (!pause) {send(true); await f.session.settled();}
    let release!:()=>void, entered!:()=>void;
    const pending=new Promise<void>(resolve=>{release=resolve});
    const started=new Promise<void>(resolve=>{entered=resolve});
    vi.mocked(transport.replacePublishedTrack).mockImplementationOnce(async()=>{entered();await pending});
    const replacing=f.session.setLocalStream(next,"Nova",room.id);
    await started;
    vi.mocked(transport.setPeerVideoActive).mockClear();
    send(pause); release(); await replacing; await f.session.settled();
    expect(transport.setPeerVideoActive).toHaveBeenCalledExactlyOnceWith(person.id,next.getVideoTracks()[0],!pause);
    f.session.close();
  });
  it("keeps negotiation failures in the affected room and retries only its peers", async () => {
    const f = fixture(), other = { ...room, id: "other" };
    f.update({ rooms: [room, other], joinedRoomIds: [room.id, other.id] });
    f.session.start();
    await f.session.settled();
    expect(f.client.request).not.toHaveBeenCalledWith("sharing", expect.anything());
    f.callbacks[0]!.onNegotiationError?.(person.id, new Error("negotiation"));
    expect(f.session.getSnapshot().errorsByRoom?.room).toContain("negociar");
    expect(f.session.getSnapshot().errorsByRoom?.room).toContain(person.name);
    expect(f.session.getSnapshot().errorsByRoom?.other).toBeUndefined();
    await f.session.retry(room.id);
    expect(f.transports[0]!.recoverPeer).toHaveBeenCalledOnce();
    expect(f.transports[1]!.recoverPeer).not.toHaveBeenCalled();
    expect(f.session.getSnapshot().errorsByRoom?.room).toBe("");
    f.session.close();
  });
  it("releases obsolete remote listeners while retaining early ontrack streams for metadata", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const remotes = Array.from({ length: 8 }, (_, index) => {
      const track = Object.assign(new EventTarget(), {
        id: `track-${index}`,
        kind: "video",
        readyState: "live",
        muted: false,
      });
      const remove = vi.spyOn(track, "removeEventListener");
      const stream = {
        id: `remote-${index}`,
        getTracks: () => [track],
        getVideoTracks: () => [track],
      } as unknown as MediaStream;
      return { stream, track, remove };
    });
    try {
      const update = (screenId: string) =>
        f.update({
          rooms: [
            {
              ...room,
              members: [
                {
                  ...person,
                  streamId: screenId,
                  cameraSharing: true,
                  cameraStreamId: remotes[0]!.stream.id,
                },
              ],
            },
          ],
        } as unknown as Parameters<typeof f.update>[0]);
      update(remotes[1]!.stream.id);
      f.session.start();
      await f.session.settled();
      for (const remote of remotes)
        f.callbacks[0]!.onRemoteStream(person.id, remote.stream);
      expect(
        remotes.filter((remote) => remote.remove.mock.calls.length === 0),
      ).toHaveLength(4);
      expect(remotes[0]!.remove).not.toHaveBeenCalled();
      expect(remotes[1]!.remove).not.toHaveBeenCalled();
      expect(remotes[7]!.remove).not.toHaveBeenCalled();
      update(remotes[7]!.stream.id);
      await f.session.settled();
      expect(
        f.session.getSnapshot().shares.find((share) => share.kind === "screen")
          ?.stream,
      ).toBe(remotes[7]!.stream);
      await vi.advanceTimersByTimeAsync(15001);
      expect(remotes[6]!.remove).toHaveBeenCalled();
      expect(remotes[7]!.remove).not.toHaveBeenCalled();
      remotes[7]!.track.readyState = "ended";
      remotes[7]!.track.dispatchEvent(new Event("ended"));
      expect(remotes[7]!.remove).toHaveBeenCalled();
    } finally {
      f.session.close();
      vi.useRealTimers();
    }
  });
  it("does not reconfigure unchanged sender quality on presence changes", async () => {
    const f = fixture(),
      capture = stream(video("screen"));
    f.session.start();
    await f.session.setLocalStream(capture, "Tela", room.id);
    const transport = f.transports[0]!;
    f.update({
      rooms: [{ ...room, members: [{ ...person, name: "Nome novo" }] }],
    });
    await f.session.settled();
    f.update({ activeRoomId: room.id });
    await f.session.settled();
    expect(transport.configurePublishedVideoTrack).not.toHaveBeenCalled();
    await f.session.setLocalStream(capture, "Tela", room.id, {
      ...defaultQuality,
      bitrate: 20,
      mode: "custom",
    });
    expect(
      transport.configurePublishedVideoTrack,
    ).toHaveBeenCalledExactlyOnceWith(
      capture.getVideoTracks()[0],
      expect.objectContaining({ maxBitrate: 20_000_000 }),
    );
    f.update({ activeRoomId: room.id });
    await f.session.settled();
    expect(transport.configurePublishedVideoTrack).toHaveBeenCalledOnce();
    f.session.close();
  });
  it("publishes screen and camera to explicit rooms independently of focus and scoped leaving", async () => {
    const f = fixture(),
      second = { ...room, id: "room-two" };
    f.update({
      rooms: [room, second],
      joinedRoomIds: [room.id, second.id],
      activeRoomId: second.id,
    });
    f.session.start();
    await f.session.settled();
    const screenTrack = video("screen-one"),
      cameraTrack = video("camera-two"),
      screen = stream(screenTrack),
      camera = stream(cameraTrack);
    await f.session.setLocalStream(screen, "Tela A", room.id);
    await f.session.setCameraStream(camera, second.id);
    expect(f.transports).toHaveLength(2);
    expect(f.transports[0]!.publishTrack).toHaveBeenCalledExactlyOnceWith(
      screenTrack,
      screen,
      expect.objectContaining({ source: "screen" }),
    );
    expect(f.transports[1]!.publishTrack).toHaveBeenCalledExactlyOnceWith(
      cameraTrack,
      camera,
      expect.objectContaining({ source: "camera" }),
    );
    expect(f.client.request).toHaveBeenCalledWith(
      "sharing",
      expect.objectContaining({
        roomId: room.id,
        kind: "screen",
        streamId: screen.id,
        sharing: true,
      }),
    );
    expect(f.client.request).toHaveBeenCalledWith(
      "sharing",
      expect.objectContaining({
        roomId: second.id,
        kind: "camera",
        streamId: camera.id,
        sharing: true,
      }),
    );
    f.update({ activeRoomId: room.id });
    await f.session.settled();
    expect(f.transports[0]!.leave).not.toHaveBeenCalled();
    expect(f.transports[1]!.leave).not.toHaveBeenCalled();
    expect(f.transports[0]!.publishTrack).toHaveBeenCalledOnce();
    expect(f.transports[1]!.publishTrack).toHaveBeenCalledOnce();
    f.signal({
      roomId: second.id,
      from: person.id,
      kind: "offer",
      payload: { type: "offer", sdp: "camera-room" },
    });
    await f.session.settled();
    expect(f.transports[1]!.acceptOffer).toHaveBeenCalledWith(person.id, {
      type: "offer",
      sdp: "camera-room",
    });
    f.update({ joinedRoomIds: [second.id], activeRoomId: second.id });
    await f.session.settled();
    expect(f.transports[0]!.leave).toHaveBeenCalledOnce();
    expect(f.transports[1]!.leave).not.toHaveBeenCalled();
    expect(f.transports[1]!.unpublishTrack).not.toHaveBeenCalled();
    f.session.close();
  });
  it("replaces the screen source and stops it without replacing or stopping camera", async () => {
    const f = fixture();
    f.session.start();
    const first = video("screen-before"),
      second = video("screen-after"),
      camera = video("camera"),
      cameraStream = stream(camera);
    const firstStream = stream(first);
    await f.session.setLocalStream(firstStream, "Tela inicial", room.id);
    await f.session.setCameraStream(cameraStream, room.id);
    await f.session.setLocalStream(stream(second), "Outra fonte", room.id);
    const transport = f.transports[0]!;
    expect(transport.replacePublishedTrack).toHaveBeenCalledExactlyOnceWith(
      first,
      second,
      firstStream,
    );
    expect(transport.publishTrack).toHaveBeenCalledTimes(2);
    await f.session.setLocalStream(null, "", room.id);
    expect(transport.unpublishTrack).toHaveBeenCalledExactlyOnceWith(second);
    expect(f.client.request).toHaveBeenCalledWith(
      "sharing",
      expect.objectContaining({
        roomId: room.id,
        kind: "screen",
        sharing: false,
      }),
    );
    expect(
      f.client.request.mock.calls.filter(
        ([op, data]) =>
          op === "sharing" && data.kind === "camera" && data.sharing === true,
      ),
    ).toHaveLength(1);
    expect(transport.leave).not.toHaveBeenCalled();
    await f.session.setCameraStream(null, room.id);
    expect(transport.unpublishTrack).toHaveBeenLastCalledWith(camera);
    f.session.close();
  });
  it("never sends an existing capture to newly joined rooms", async () => {
    const f = fixture();
    f.session.start();
    const capture = stream(video("stay-in-first"));
    await f.session.setLocalStream(capture, "Tela", room.id);
    const second = { ...room, id: "second" };
    f.update({
      rooms: [room, second],
      joinedRoomIds: [room.id, second.id],
      activeRoomId: second.id,
    });
    await f.session.settled();
    expect(f.transports[1]!.publishTrack).not.toHaveBeenCalled();
    expect(
      f.client.request.mock.calls.filter(
        ([op, data]) =>
          op === "sharing" &&
          data.roomId === second.id &&
          data.sharing === true,
      ),
    ).toHaveLength(0);
    f.session.close();
  });
  it("keeps a peer's screen and camera distinct when its screen stream is replaced", async () => {
    const f = fixture();
    const makeRemote = (id: string) => {
      const track = Object.assign(new EventTarget(), {
        id: `${id}-video`,
        kind: "video",
        readyState: "live",
        muted: false,
      });
      return {
        id,
        getTracks: () => [track],
        getVideoTracks: () => [track],
      } as unknown as MediaStream;
    };
    const screen = makeRemote("screen-before"),
      camera = makeRemote("camera"),
      replacement = makeRemote("screen-after");
    f.update({
      rooms: [
        {
          ...room,
          members: [
            {
              ...person,
              streamId: screen.id,
              cameraSharing: true,
              cameraStreamId: camera.id,
            },
          ],
        },
      ],
    } as unknown as Parameters<typeof f.update>[0]);
    f.session.start();
    await f.session.settled();
    f.callbacks[0]!.onRemoteStream(person.id, screen);
    f.callbacks[0]!.onRemoteStream(person.id, camera);
    expect(
      f.session
        .getSnapshot()
        .shares.map((share) => [share.kind, share.stream.id]),
    ).toEqual([
      ["screen", screen.id],
      ["camera", camera.id],
    ]);
    f.callbacks[0]!.onRemoteStream(person.id, replacement);
    f.update({
      rooms: [
        {
          ...room,
          members: [
            {
              ...person,
              streamId: replacement.id,
              cameraSharing: true,
              cameraStreamId: camera.id,
            },
          ],
        },
      ],
    } as unknown as Parameters<typeof f.update>[0]);
    await f.session.settled();
    expect(
      f.session
        .getSnapshot()
        .shares.map((share) => [share.kind, share.stream.id]),
    ).toEqual([
      ["screen", replacement.id],
      ["camera", camera.id],
    ]);
    f.session.close();
  });
  it("connects only room members and authorizes media before publishing existing capture", async () => {
    const f = fixture();
    f.session.start();
    await f.session.setLocalStream(stream(video("screen-1")), "Tela");
    await f.session.settled();
    expect(f.transports[0]!.requireMediaAuthorization).toHaveBeenCalledOnce();
    expect(f.transports[0]!.connectPeer).toHaveBeenCalledWith("peer-b", true);
    expect(f.transports[0]!.authorizePeerMedia).toHaveBeenCalledWith("peer-b");
    expect(f.transports[0]!.publishTrack).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "video" }),
      expect.anything(),
      expect.objectContaining({ source: "screen", maxFramerate: 30 }),
    );
    expect(f.client.request).toHaveBeenCalledWith(
      "sharing",
      expect.objectContaining({ sharing: true }),
    );
    f.session.close();
  });
  it("replaces a source and unpublishes stopped capture without requesting microphone", async () => {
    const f = fixture();
    f.session.start();
    const first = video("first"),
      second = video("second");
    await f.session.setLocalStream(stream(first), "Primeira");
    await f.session.setLocalStream(stream(second), "Segunda");
    expect(f.transports[0]!.replacePublishedTrack).toHaveBeenCalledWith(
      first,
      second,
      expect.anything(),
    );
    await f.session.setLocalStream(null, "");
    expect(f.transports[0]!.unpublishTrack).toHaveBeenCalledWith(second);
    expect(f.client.request).toHaveBeenLastCalledWith(
      "sharing",
      expect.objectContaining({ sharing: false }),
    );
    f.session.close();
  });
  it("ignores a stale or foreign signal and tears down the transport on lost membership", async () => {
    const f = fixture();
    f.session.start();
    await f.session.settled();
    f.signal({
      roomId: "other",
      from: "peer-b",
      kind: "offer",
      payload: { type: "offer", sdp: "test" },
    });
    f.signal({
      roomId: "room",
      from: "stranger",
      kind: "offer",
      payload: { type: "offer", sdp: "test" },
    });
    await f.session.settled();
    expect(f.transports[0]!.acceptOffer).not.toHaveBeenCalled();
    f.update({
      status: "reconnecting",
      activeRoomId: null as unknown as string,
    });
    await f.session.settled();
    expect(f.transports[0]!.leave).toHaveBeenCalledOnce();
    expect(f.session.getSnapshot().shares).toEqual([]);
    f.session.close();
  });
  it("recreates a reconnected member and ignores signals from the previous connection", async () => {
    const f = fixture();
    f.session.start();
    await f.session.settled();
    f.update({
      rooms: [
        { ...room, members: [{ ...person, connectionId: "next-connection" }] },
      ],
    } as unknown as Parameters<typeof f.update>[0]);
    await f.session.settled();
    expect(f.transports[0]!.disconnectPeer).toHaveBeenCalledWith("peer-b");
    f.signal({
      roomId: "room",
      from: "peer-b",
      connectionId: "old-connection",
      kind: "offer",
      payload: { type: "offer", sdp: "test" },
    });
    await f.session.settled();
    expect(f.transports[0]!.acceptOffer).not.toHaveBeenCalled();
    f.session.close();
  });
});
