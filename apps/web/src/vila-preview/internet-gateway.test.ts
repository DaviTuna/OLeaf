import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { InternetGateway, STUN_ONLY_ICE_SERVERS } from './internet-gateway';
import type { InternetGatewayOptions } from './internet-gateway';

const fingerprint = 'b'.repeat(64);
const nodeId = `oleaf-v1-node-${fingerprint}`;
const roomId = 'test-room';
const code = 'ABCD2345';
const roomPeer = `oleaf-v1-room-${code}`;
const roomMetadata = { v: 1, kind: 'room', code };
const streamId = 'a'.repeat(32);

class TestSocket extends EventTarget {
  readyState = 0;
  bufferedAmount = 0;
  frames: Record<string, unknown>[] = [];
  open() { this.readyState = 1; this.dispatchEvent(new Event('open')); }
  receive(frame: object) {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(frame) }));
  }
  send(data: string) { this.frames.push(JSON.parse(data)); }
  close() { this.readyState = 3; this.dispatchEvent(new Event('close')); }
}

class TestConnection extends EventEmitter {
  open = false;
  reliable = true;
  serialization = 'raw';
  dataChannel = { bufferedAmount: 0 };
  sent: number[][] = [];
  close = vi.fn(() => { this.open = false; this.emit('close'); });
  constructor(readonly peer: string, readonly metadata: unknown) { super(); }
  establish() { this.open = true; this.emit('open'); }
  send(data: Uint8Array) { this.sent.push(Array.from(data)); }
}

class TestPeer extends EventEmitter {
  open = false;
  disconnected = false;
  destroyed = false;
  connections: TestConnection[] = [];
  constructor(readonly id: string) { super(); }
  connect(id: string, options: { metadata?: unknown }) {
    const connection = new TestConnection(id, options.metadata);
    this.connections.push(connection);
    return connection;
  }
  establish() { this.open = true; this.disconnected = false; this.emit('open', this.id); }
  loseSignal() { this.open = false; this.disconnected = true; this.emit('disconnected', this.id); }
  reconnect = vi.fn(() => this.establish());
  destroy = vi.fn(() => { this.destroyed = true; this.emit('close'); });
}

function setup(serving = false, eligible = false) {
  const sockets: TestSocket[] = [];
  const peers = new Map<string, TestPeer>();
  const publication = { roomId, code, serving, eligible };
  const info = { url: 'ws://127.0.0.1:3300/peer-tunnel', key: 'capability', fingerprint, rooms: [publication] };
  const result = { config: { signalUrl: 'ws://127.0.0.1:3300/signal', accessKey: 'key' }, roomId, code, invitation: 'OLEAF1.native', resumeProof: 'proof' };
  let collision = false;
  const native = {
    internetInfo: vi.fn(async () => info),
    connectInternet: vi.fn(async (_input: { code: string; roomId?: string }) => result),
    resumeExistingRoom: vi.fn(async (_roomId: string):Promise<typeof result|null> => null),
    resumeLocalRoom: vi.fn(async (_roomId: string) => { publication.serving = true; return result; }),
    disconnectInvite: vi.fn(async (_accessKey: string) => {}),
  };
  const createPeer = vi.fn((id: string, _options: Parameters<NonNullable<InternetGatewayOptions['createPeer']>>[1]) => {
    const peer = new TestPeer(id);
    peers.set(id, peer);
    queueMicrotask(() => {
      if (peer.destroyed) return;
      if (id === roomPeer && collision) {
        peer.emit('error', { type: 'unavailable-id' }); peer.destroy();
      } else peer.establish();
    });
    return peer as unknown as ReturnType<NonNullable<InternetGatewayOptions['createPeer']>>;
  });
  const gateway = new InternetGateway(native, { createPeer, createSocket: () => {
    const socket = new TestSocket(); sockets.push(socket);
    queueMicrotask(() => { socket.open(); socket.receive({ op: 'welcome' }); });
    return socket;
  } });
  return { gateway, peers, sockets, createPeer, native, result, publication, occupyRoom: () => { collision = true; } };
}

describe('native internet gateway', () => {
  const fixtures: ReturnType<typeof setup>[] = [];
  function fixture(serving?: boolean, eligible?: boolean) { const next = setup(serving, eligible); fixtures.push(next); return next; }
  afterEach(() => { fixtures.splice(0).forEach(({ gateway }) => gateway.close()); vi.useRealTimers(); });

  it('publishes an eligible saved room without joining or creating a participant session', async () => {
    const {gateway,native,peers}=fixture(false,true);
    await expect(gateway.publishRoom(roomId,code)).resolves.toBeUndefined();
    expect(peers.get(roomPeer)?.open).toBe(true);
    expect(native.resumeLocalRoom).not.toHaveBeenCalled();
    expect(native.connectInternet).not.toHaveBeenCalled();
  });
  it('retains the public room claim when its last participant leaves', async () => {
    const {gateway,peers,publication}=fixture(true,true);
    await gateway.publishRoom(roomId,code);
    const registered=peers.get(roomPeer)!;publication.serving=false;
    await gateway.ensureOnline();
    expect(registered.destroy).not.toHaveBeenCalled();
  });
  it('validates the same room through an existing host when another eligible copy owns the claim', async () => {
    const {gateway,native,occupyRoom,result}=fixture(false,true);occupyRoom();
    await expect(gateway.publishRoom(roomId,code)).resolves.toBeUndefined();
    expect(native.connectInternet).toHaveBeenCalledWith({roomId,code});
    expect(native.disconnectInvite).toHaveBeenCalledWith(result.config.accessKey);
    expect(native.resumeLocalRoom).not.toHaveBeenCalled();
  });

  it('authenticates one loopback session and publishes deterministic IDs with STUN only', async () => {
    const { gateway, sockets, createPeer } = fixture(true);
    await Promise.all([gateway.ensureOnline(), gateway.publishRoom(roomId, code)]);
    expect(sockets).toHaveLength(1);
    expect(sockets[0]!.frames[0]).toEqual({ op: 'hello', key: 'capability' });
    expect(createPeer.mock.calls.map(([id]) => id).sort()).toEqual([nodeId, roomPeer]);
    for (const call of createPeer.mock.calls) {
      expect(call[1]).toMatchObject({ config: { iceServers: STUN_ONLY_ICE_SERVERS } });
      expect(STUN_ONLY_ICE_SERVERS.length).toBeGreaterThan(0);
      expect(STUN_ONLY_ICE_SERVERS.every(({ urls }) => String(urls).startsWith('stun:'))).toBe(true);
    }
  });

  it('dials a reliable channel and relays native and peer TLS chunks in order', async () => {
    const { gateway, peers, sockets } = fixture();
    await gateway.ensureOnline();
    const socket = sockets[0]!;
    socket.receive({ op: 'dial', id: streamId, peerId: roomPeer, metadata: roomMetadata });
    const connection = peers.get(nodeId)!.connections[0]!;
    expect(socket.frames).toHaveLength(1);
    connection.establish();
    socket.receive({ op: 'data', id: streamId, data: 'AQI=' });
    socket.receive({ op: 'data', id: streamId, data: 'Aw==' });
    expect(connection.sent).toEqual([[1, 2], [3]]);
    connection.emit('data', new Uint8Array([4, 5]));
    connection.emit('data', new Uint8Array([6]).buffer);
    expect(socket.frames.slice(1)).toEqual([
      { op: 'ready', id: streamId },
      { op: 'data', id: streamId, data: 'BAU=' },
      { op: 'data', id: streamId, data: 'Bg==' },
    ]);
    socket.receive({ op: 'end', id: streamId });
    socket.receive({ op: 'end', id: streamId });
    expect(connection.close).toHaveBeenCalledOnce();
  });
  it('closes incoming media on node and room registrations while a data channel stays open', async () => {
    const {gateway,peers,sockets}=fixture(true);
    await gateway.publishRoom(roomId,code);
    const data=new TestConnection(nodeId,roomMetadata);
    peers.get(roomPeer)!.emit('connection',data);data.establish();
    const accept=sockets[0]!.frames.at(-1)!;
    sockets[0]!.receive({op:'ready',id:accept.id});
    for(const id of [nodeId,roomPeer]){
      const media={close:vi.fn(),answer:vi.fn()};
      peers.get(id)!.emit('call',media);
      expect(media.close).toHaveBeenCalledOnce();expect(media.answer).not.toHaveBeenCalled();
    }
    data.emit('data',new Uint8Array([1]));
    expect(sockets[0]!.frames.at(-1)).toEqual({op:'data',id:accept.id,data:'AQ=='});
  });

  it('buffers incoming bytes until native acceptance and rejects metadata for a different room', async () => {
    const { gateway, peers, sockets } = fixture(true);
    await gateway.publishRoom(roomId, code);
    const socket = sockets[0]!;
    const invalid = new TestConnection(nodeId, { ...roomMetadata, code: 'WXYZ2345' });
    peers.get(roomPeer)!.emit('connection', invalid);
    expect(invalid.close).toHaveBeenCalledOnce();
    const connection = new TestConnection(nodeId, roomMetadata);
    peers.get(roomPeer)!.emit('connection', connection);
    connection.establish();
    connection.emit('data', new Uint8Array([1]));
    connection.emit('data', new Uint8Array([2]));
    const accept = socket.frames[1]!;
    expect(accept).toEqual({ op: 'accept', id: expect.stringMatching(/^[a-f0-9]{32}$/), metadata: roomMetadata });
    expect(socket.frames).toHaveLength(2);
    socket.receive({ op: 'ready', id: accept.id });
    expect(socket.frames.slice(2)).toEqual([
      { op: 'data', id: accept.id, data: 'AQ==' },
      { op: 'data', id: accept.id, data: 'Ag==' },
    ]);
  });

  it('caps streams and data sizes, and releases all channels on loopback close', async () => {
    const { gateway, peers, sockets } = fixture();
    await gateway.ensureOnline();
    const socket = sockets[0]!, peer = peers.get(nodeId)!;
    for (let i = 0; i < 65; i++) socket.receive({ op: 'dial', id: i.toString(16).padStart(32, '0'), peerId: roomPeer, metadata: roomMetadata });
    expect(peer.connections).toHaveLength(64);
    expect(socket.frames.at(-1)).toMatchObject({ op: 'end', reason: 'limit' });
    const first = peer.connections[0]!;
    first.establish(); first.emit('data', new Uint8Array(32 * 1024 + 1));
    expect(first.close).toHaveBeenCalledOnce();
    socket.close();
    expect(peer.connections.every((connection) => connection.close.mock.calls.length === 1)).toBe(true);
  });

  it('bounds data buffered before native acceptance across streams', async () => {
    const { gateway, peers, sockets } = fixture(true);
    await gateway.publishRoom(roomId, code);
    const owner = peers.get(roomPeer)!;
    const one = new TestConnection(nodeId, roomMetadata), two = new TestConnection(nodeId, roomMetadata);
    owner.emit('connection', one); one.establish();
    owner.emit('connection', two); two.establish();
    const chunk = new Uint8Array(32 * 1024);
    for (let i = 0; i < 63; i++) one.emit('data', chunk);
    two.emit('data', chunk);
    expect(sockets[0]!.frames.at(-1)).toMatchObject({ op: 'end', reason: 'limit' });
    expect(two.close).toHaveBeenCalledOnce();
    expect(one.close).not.toHaveBeenCalled();
  });

  it('bounds the number of pending chunks when the remote sends tiny frames', async () => {
    const { gateway, peers, sockets } = fixture(true);
    await gateway.publishRoom(roomId, code);
    const connection = new TestConnection(nodeId, roomMetadata);
    peers.get(roomPeer)!.emit('connection', connection); connection.establish();
    for (let i = 0; i < 257; i++) connection.emit('data', new Uint8Array([1]));
    expect(sockets[0]!.frames.at(-1)).toMatchObject({ op: 'end', reason: 'limit' });
    expect(connection.close).toHaveBeenCalledOnce();
  });

  it('preserves established streams across a signaling disconnect and reuses the Peer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const { gateway, peers, sockets, createPeer } = fixture();
    await gateway.ensureOnline();
    const socket = sockets[0]!, peer = peers.get(nodeId)!;
    socket.receive({ op: 'dial', id: streamId, peerId: roomPeer, metadata: roomMetadata });
    const connection = peer.connections[0]!; connection.establish(); peer.loseSignal();
    socket.receive({ op: 'data', id: streamId, data: 'AQ==' });
    expect(connection.sent).toEqual([[1]]);
    await vi.advanceTimersByTimeAsync(6000);
    expect(peer.reconnect).toHaveBeenCalledOnce();
    expect(createPeer).toHaveBeenCalledOnce();
    expect(connection.close).not.toHaveBeenCalled();
  });

  it('reports explicit PeerJS absence for the matching unopened dial only', async () => {
    const { gateway, peers, sockets } = fixture();
    await gateway.ensureOnline();
    const socket = sockets[0]!, peer = peers.get(nodeId)!;
    socket.receive({ op: 'dial', id: streamId, peerId: roomPeer, metadata: roomMetadata });
    socket.receive({ op: 'dial', id: 'b'.repeat(32), peerId: roomPeer, metadata: roomMetadata });
    peer.connections[1]!.establish();
    peer.emit('error', { type: 'peer-unavailable', message: 'Could not connect to peer oleaf-v1-room-XXXX2222' });
    expect(socket.frames.at(-1)).toMatchObject({ op: 'ready' });
    peer.emit('error', { type: 'peer-unavailable', message: `Could not connect to peer ${roomPeer}` });
    expect(socket.frames.at(-1)).toEqual({ op: 'end', id: streamId, reason: 'peer-unavailable' });
    expect(peer.connections[1]!.close).not.toHaveBeenCalled();
  });

  it('uses the won public claim to resume without dialing its own alias', async () => {
    const { gateway, native, peers, result } = fixture(false,true);
    native.connectInternet.mockRejectedValueOnce(new Error('Coordinator offline [peer-unavailable]'));
    native.resumeLocalRoom.mockImplementationOnce(async () => { expect(peers.get(roomPeer)?.open).toBe(true); return result; });
    await expect(gateway.resumeSavedRoom(roomId, code)).resolves.toEqual(result);
    expect(native.connectInternet).not.toHaveBeenCalled();
    expect(native.resumeLocalRoom).toHaveBeenCalledWith(roomId);
  });

  it('keeps a claimed room registered while its first member joins the restored coordinator', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    const { gateway, native, peers, result } = fixture(false,true);
    native.connectInternet.mockRejectedValueOnce(new Error('Coordinator offline [peer-unavailable]'));
    native.resumeLocalRoom.mockResolvedValueOnce(result);
    await gateway.resumeSavedRoom(roomId, code);
    await vi.advanceTimersByTimeAsync(8000);
    expect(peers.get(roomPeer)!.destroy).not.toHaveBeenCalled();
  });

  it('uses the deterministic room coordinator when another member wins the claim', async () => {
    const { gateway, native, result, createPeer, occupyRoom, publication } = fixture();
    occupyRoom();
    native.connectInternet.mockImplementationOnce(async () => {
      publication.eligible = true;
      throw new Error('Coordinator offline [peer-unavailable]');
    });
    await expect(gateway.resumeSavedRoom(roomId, code)).resolves.toEqual(result);
    expect(native.connectInternet).toHaveBeenCalledTimes(2);
    expect(native.resumeLocalRoom).not.toHaveBeenCalled();
    expect(createPeer.mock.calls.map(([id]) => id)).toEqual([nodeId, roomPeer]);
  });

  it('resumes through the known native coordinator without claiming the free alias when ineligible',async()=>{
    const {gateway,native,result,createPeer}=fixture(false,false);
    native.resumeExistingRoom.mockResolvedValueOnce(result);
    native.connectInternet.mockRejectedValueOnce(new Error('No public alias [peer-unavailable]'));
    await expect(gateway.resumeSavedRoom(roomId,code)).resolves.toEqual(result);
    expect(native.resumeExistingRoom).toHaveBeenCalledWith(roomId);
    expect(native.resumeLocalRoom).not.toHaveBeenCalled();
    expect(native.connectInternet).not.toHaveBeenCalled();
    await vi.waitFor(()=>expect(createPeer.mock.calls.map(([id])=>id)).toEqual([nodeId]));
  });
  it('releases a recent claim when native eligibility moves to another coordinator',async()=>{
    const {gateway,native,result,createPeer,peers,publication}=fixture(false,true);
    native.connectInternet.mockRejectedValue(new Error('No public alias [peer-unavailable]'));
    native.resumeLocalRoom.mockResolvedValue(result);
    await gateway.resumeSavedRoom(roomId,code);
    const previous=peers.get(roomPeer)!;
    publication.eligible=false;
    native.resumeExistingRoom.mockResolvedValueOnce(result);
    await expect(gateway.resumeSavedRoom(roomId,code)).resolves.toEqual(result);
    await vi.waitFor(()=>expect(previous.destroy).toHaveBeenCalledOnce());
    expect(createPeer.mock.calls.map(([id])=>id)).toEqual([nodeId,roomPeer]);
  });
  it.each(['Signaling unavailable', 'WebRTC negotiation timed out'])('preserves the saved room on %s', async (error) => {
    const { gateway, native, createPeer } = fixture();
    native.connectInternet.mockRejectedValueOnce(new Error(error));
    await expect(gateway.resumeSavedRoom(roomId, code)).rejects.toThrow(error);
    expect(native.resumeLocalRoom).not.toHaveBeenCalled();
    expect(createPeer.mock.calls.map(([id]) => id)).toEqual([nodeId]);
  });
});
