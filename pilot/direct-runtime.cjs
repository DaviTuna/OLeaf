"use strict";
const http = require("node:http");
const https = require("node:https");
const tls = require("node:tls");
const path = require("node:path");
const {isIP} = require("node:net");
const {once} = require("node:events");
const {createHash, randomBytes, timingSafeEqual} = require("node:crypto");
const {WebSocket, WebSocketServer} = require("ws");
const {createPilotServer} = require("./server.cjs");
const {loadIdentity} = require("./direct-identity.cjs");
const {encodeInvite, decodeInvite, getEndpoints, parseAddress} = require("./direct-invite.cjs");
const succession = require("./succession.cjs");

const maxPayload = 128 * 1024;
const headers = {maxHeaderSize:8192, requestTimeout:6000, headersTimeout:6000, connectionsCheckingInterval:1500};
const unavailable = () => new Error("Não foi possível alcançar a sala. Confira se o anfitrião está com o OLeaf aberto e se o endereço e a porta são acessíveis.");
function listen(server, host, port) {
  const ready = once(server, "listening");
  server.listen({host, port});
  return ready.then(() => server.address().port);
}
function rejectUpgrade(socket) { socket.destroy(); }
function send(socket, data) {
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > 2 * 1024 * 1024) { socket.terminate(); return; }
  socket.send(data, {binary:false}, err => { if (err) socket.terminate(); });
}
function guestHeaders(invite) {
  return {
    "x-oleaf-room": invite.roomId, "x-oleaf-code": invite.code,
    "x-oleaf-grant": invite.token, "x-oleaf-expiry": String(invite.expiresAt),
  };
}
async function startDirectRuntime({profilePath, host, port = 0, advertisedHosts} = {}) {
  if (!profilePath || (host !== undefined && !isIP(host)) || !Number.isInteger(port) || port < 0 || port > 65535
      || (advertisedHosts !== undefined && (!Array.isArray(advertisedHosts) || !advertisedHosts.every(value => isIP(value))))) {
    throw new Error("Configuração de conexão direta inválida.");
  }
  const identity = loadIdentity(profilePath);
  const pilot = createPilotServer({directMode:true, accessKey:identity.accessKey, port:0,
    storagePath:path.join(profilePath, "direct-rooms-v1.json")});
  const local = await pilot.start();
  const sockets = new Set(), servers = new Set(), routes = new Map();
  const standbys = new Map(), replicas = new Map();
  let tlsListener, bridgeListener, closing, stopped = false, pendingConnections = 0;
  function track(socket) {
    sockets.add(socket);
    socket.on("error", () => {});
    socket.once("close", () => sockets.delete(socket));
  }
  function manage(server) {
    servers.add(server);
    server.maxConnections = 48;
    server.on("connection", track);
    return server;
  }
  function running() { if (stopped) throw new Error("A conexão direta foi encerrada."); }
  function ensureTLSListener() {
    running();
    tlsListener ??= (async () => {
      const server = manage(https.createServer({...headers, key:identity.key, cert:identity.cert, minVersion:"TLSv1.2", handshakeTimeout:4000},
        (_req, res) => res.writeHead(404, {Connection:"close"}).end()));
      server.on("upgrade", (req, socket, head) => {
        const fields = req.headers;
        const server = replicas.get(fields["x-oleaf-room"])?.pilot ?? pilot;
        server.upgradeGuest(req, socket, head, {
          roomId:fields["x-oleaf-room"], code:fields["x-oleaf-code"],
          token:fields["x-oleaf-grant"], expiresAt:Number(fields["x-oleaf-expiry"]),
        });
      });
      let listenHost = host ?? "::";
      let bound;
      try { bound = await listen(server, listenHost, port); }
      catch (error) {
        if (host || !["EAFNOSUPPORT", "EADDRNOTAVAIL"].includes(error.code)) throw error;
        running(); listenHost = "0.0.0.0"; bound = await listen(server, listenHost, port);
      }
      return {host: listenHost, port: bound};
    })().catch(error => { tlsListener = undefined; throw error; });
    return tlsListener;
  }

  async function pin(endpoint, fingerprint, timeout, signal) {
    running();
    signal?.throwIfAborted();
    // The invitation's SHA256 pin is the trust anchor for this single connection.
    // No HTTP upgrade, grant, name or other application bytes are written before verification.
    const socket = tls.connect({...endpoint, minVersion:"TLSv1.2", rejectUnauthorized:false});
    track(socket);
    if (signal) {
      const abort = () => socket.destroy();
      signal.addEventListener("abort", abort, {once:true});
      socket.once("close", () => signal.removeEventListener("abort", abort));
    }
    const timer = setTimeout(() => socket.destroy(unavailable()), timeout);
    try {
      const secure = new Promise((resolve, reject) => {
        function cleanup() { socket.off("secureConnect", ready); socket.off("close", closed); socket.off("error", failed); }
        function ready() { cleanup(); resolve(); }
        function closed() { cleanup(); reject(unavailable()); }
        function failed(error) { cleanup(); reject(error); }
        socket.once("secureConnect", ready); socket.once("close", closed); socket.once("error", failed);
      });
      await secure;
      const raw = socket.getPeerCertificate().raw;
      if (!raw || !timingSafeEqual(createHash("sha256").update(raw).digest(), Buffer.from(fingerprint, "hex"))) {
        throw new Error("A identidade TLS do anfitrião difere da indicada no convite.");
      }
      running();
      return socket;
    } catch (error) { socket.destroy(); throw error; }
    finally { clearTimeout(timer); }
  }
  async function openRemote(invite, signal) {
    if (invite.fingerprint === identity.fingerprint && tlsListener) {
      const bound = await tlsListener;
      const host = bound.host === "::" ? "::1" : bound.host === "0.0.0.0" ? "127.0.0.1" : bound.host;
      invite = {...invite,endpoints:[{host,port:bound.port}]};
    }
    const end = performance.now() + 6500;
    for (let i = 0; i < invite.endpoints.length; i++) {
      running();
      signal?.throwIfAborted();
      const remaining = end - performance.now();
      if (remaining <= 0 || invite.expiresAt <= Date.now()) break;
      const endpoint = invite.endpoints[i];
      const timeout = Math.max(1, Math.min(4000, Math.floor(remaining / (invite.endpoints.length - i))));
      const attemptEnd = performance.now() + timeout;
      let secure, remote;
      try {
        secure = await pin(endpoint, invite.fingerprint, timeout, signal);
        signal?.throwIfAborted();
        const handshakeTimeout = Math.ceil(attemptEnd - performance.now());
        if (handshakeTimeout < 1) throw unavailable();
        const address = isIP(endpoint.host) === 6 ? "[" + endpoint.host + "]" : endpoint.host;
        remote = new WebSocket("wss://" + address + ":" + endpoint.port + "/signal", {
          createConnection: () => secure, headers:guestHeaders(invite), handshakeTimeout,
          maxPayload, perMessageDeflate:false,
        });
        remote.on("error", () => {});
        await once(remote, "open");
        signal?.throwIfAborted();
        return remote;
      } catch (error) {
        remote?.terminate(); secure?.destroy();
        signal?.throwIfAborted();
        if (/403/.test(error.message)) throw new Error("O anfitrião recusou o convite. Peça um novo convite.");
        if (i === invite.endpoints.length - 1 && /identidade TLS/.test(error.message)) throw error;
      }
    }
    throw unavailable();
  }

  function observeCheckpoint(route, peerId, state, proof) {
    if (route.revoked || !succession.token(proof) || state?.roomId !== route.invite.roomId || !succession.sameGrant(state.grant,route.invite)) return;
    const proofHash = succession.hash(proof);
    const designated = state.successorId === peerId && Array.isArray(state.candidates)
      ? state.candidates.find(candidate => candidate?.peerId === peerId)?.invitation : undefined;
    const checkpoint = route.checkpoints.get(proofHash);
    if (checkpoint && (state.term < checkpoint.term || (state.term === checkpoint.term && state.revision < checkpoint.revision))) return;
    route.checkpoints.set(proofHash,{peerId,stateId:state.stateId,term:state.term,revision:state.revision,designated});
    const entry = standbys.get(state.roomId);
    if (entry?.source !== route || entry.self.tokenHash !== proofHash || entry.self.identity.id !== peerId) return proofHash;
    if (entry.state.stateId !== state.stateId) {
      // Once this installation has consented to host the room, advance its standby before notifying the renderer.
      const self = succession.checkState(state,proof);
      succession.check(self.identity.id === peerId && state.ownerTokenHash === entry.state.ownerTokenHash &&
        state.term === entry.state.term && state.coordinatorId === entry.state.coordinatorId &&
        state.revision > entry.state.revision && state.room.createdAt === entry.state.room.createdAt &&
        state.room.ownerId === entry.state.room.ownerId && pilot.allowsReplica(state,self));
      const images = pilot.replicaAssets(state,entry.assets,entry.avatars);
      Object.assign(entry,{state,self,...images});
    }
    entry.elected = entry.invitation === designated;
    return proofHash;
  }

  function revokeCheckpoint(route, proofHash, roomClosed) {
    if (roomClosed) {
      route.revoked = true;
      route.checkpoints.clear();
    } else if (proofHash) route.checkpoints.delete(proofHash);
    const entry = standbys.get(route.invite.roomId);
    if (entry && entry.source.invite.fingerprint === route.invite.fingerprint && succession.sameGrant(entry.state.grant,route.invite)
        && (roomClosed || entry.self.tokenHash === proofHash)) standbys.delete(route.invite.roomId);
  }

  function attachBridge(client) {
    let upstream, route, busy = false;
    const lifetime = new AbortController();
    const deadline = setTimeout(() => client.terminate(), 12_000);
    client.on("error", () => {});
    client.once("close", () => {
      clearTimeout(deadline);
      lifetime.abort();
      route?.clients.delete(client);
      upstream?.terminate();
    });
    client.on("message", async (raw, binary) => {
      if (binary) { client.terminate(); return; }
      if (upstream) { send(upstream, raw); return; }
      if (busy) { client.terminate(); return; }
      busy = true;
      try {
        const first = JSON.parse(raw);
        route = routes.get(first?.data?.key);
        if (first?.op !== "hello" || !route || route.revoked || route.invite.expiresAt <= Date.now()) {
          client.close(1008, "Convite inválido"); return;
        }
        route.clients.add(client);
        const signal = AbortSignal.any([lifetime.signal, route.lifetime.signal]);
        const remote = await openRemote(route.invite, signal);
        if (client.readyState !== WebSocket.OPEN || signal.aborted) { remote.terminate(); return; }
        upstream = remote;
        let peerId, proofHash;
        upstream.once("close", (code, reason) => {
          if (code === 1008 && peerId) revokeCheckpoint(route,proofHash,reason.toString() === "Sala encerrada");
          if (client.readyState === WebSocket.OPEN && code === 1008) client.close(1008, "Convite encerrado");
          else client.terminate();
        });
        upstream.on("message", (frame, isBinary) => {
          if (isBinary) { client.terminate(); return; }
          // Bind native imports to the authenticated peer and checkpoint actually received on this pinned route.
          try {
            const msg = JSON.parse(frame);
            if (!peerId && msg.id === first.id && msg.ok && succession.token(msg.result?.resumeToken)) {
              peerId = msg.result.identity?.id;
            }
            if (peerId && msg.event === "succession") proofHash = observeCheckpoint(route,peerId,msg.data,msg.proof) ?? proofHash;
          } catch { /* The renderer handles invalid protocol frames. */ }
          send(client,frame);
        });
        client.once("close", () => {
          // The latest verified import remains available during failover. Limit retained closed sessions.
          if (route.checkpoints.size > 64) route.checkpoints.delete(proofHash);
        });
        first.data.key = route.invite.token;
        send(upstream, JSON.stringify(first));
        clearTimeout(deadline);
      } catch { client.terminate(); }
    });
  }
  function ensureBridge() {
    running();
    bridgeListener ??= (async () => {
      const bridge = manage(http.createServer(headers, (_req, res) => res.writeHead(404, {Connection:"close"}).end()));
      const wss = new WebSocketServer({noServer:true, perMessageDeflate:false, maxPayload});
      bridge.once("close", () => wss.close());
      bridge.on("upgrade", (req, socket, head) => {
        if (req.url !== "/signal" || req.headers.host !== "127.0.0.1:" + bridge.address().port
          || (req.headers.origin && !/^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(req.headers.origin))
          || wss.clients.size >= 32) return rejectUpgrade(socket);
        wss.handleUpgrade(req, socket, head, attachBridge);
      });
      return listen(bridge, "127.0.0.1", 0);
    })().catch(error => { bridgeListener = undefined; throw error; });
    return bridgeListener;
  }

  function findRoute(invite) {
    for (const [key, route] of routes) {
      if (route.invite.token === invite.token && route.invite.fingerprint === invite.fingerprint) return key;
    }
  }
  function disconnectInvite(accessKey) {
    const route = routes.get(accessKey);
    if (!route) return;
    routes.delete(accessKey);
    route.lifetime.abort();
    for (const client of route.clients) client.terminate();
    route.clients.clear();
  }
  function compareState(state, previous) {
    if (!previous) return;
    succession.check(state.term > previous.term || (state.term === previous.term &&
      state.coordinatorId === previous.coordinatorId && (state.stateId === previous.stateId || state.revision > previous.revision)));
  }
  function pruneExpired() {
    for (const [id, entry] of standbys) if (entry.state.grant.expiresAt <= Date.now()) standbys.delete(id);
    for (const [id, entry] of replicas) if (!entry.pilot.validGrant(entry.state.grant)) {
      replicas.delete(id);
      void entry.pilot.close().catch(() => {});
    }
  }
  return {
    config: {signalUrl:local.url.replace("http:", "ws:") + "/signal", accessKey:identity.accessKey, direct:true, profileScope:"oleaf.direct.local"},
    async makeInvite({roomId, code, token, expiresAt, address} = {}) {
      running();
      const hostPilot = replicas.get(roomId)?.pilot ?? pilot;
      const grant = hostPilot.validGrant({roomId, code, token, expiresAt});
      if (!grant) throw new Error("Este convite de sala é inválido ou já expirou.");
      if (address) parseAddress(address, port || 1);
      const bound = await ensureTLSListener();
      running();
      return encodeInvite({v:1, fingerprint:identity.fingerprint, endpoints:getEndpoints({...bound, advertisedHosts, address}), ...grant});
    },
    async prepareSuccession({state,proof,assets,avatars} = {}) {
      running();
      pruneExpired();
      const self = succession.checkState(state,proof);
      const source = [...routes.values()].find(route => {
        const checkpoint = route.checkpoints.get(self.tokenHash);
        return succession.sameGrant(state.grant,route.invite) && checkpoint?.peerId === self.identity.id && checkpoint.stateId === state.stateId &&
          checkpoint.term === state.term && checkpoint.revision >= state.revision;
      });
      succession.check(source && pilot.allowsReplica(state,self));
      const active = replicas.get(state.roomId);
      if (active) succession.check(active.self.tokenHash === self.tokenHash && active.state.ownerTokenHash === state.ownerTokenHash &&
        succession.sameGrant(active.state.grant,state.grant) && state.term > active.state.term);
      // Only retain referenced image data. Validation runs before the standby is published.
      const images = pilot.replicaAssets(state,assets,avatars,standbys.get(state.roomId));
      const bound = await ensureTLSListener();
      running();
      const previous = standbys.get(state.roomId);
      succession.check(!previous || previous.self.tokenHash === self.tokenHash);
      compareState(state,previous?.state);
      succession.check(standbys.size < 32 || previous);
      const invitation = encodeInvite({v:1,fingerprint:identity.fingerprint,endpoints:getEndpoints({...bound,advertisedHosts}),...state.grant});
      const latest = source.checkpoints.get(self.tokenHash);
      succession.check(latest?.stateId === state.stateId);
      standbys.set(state.roomId,{state,self,invitation,source,elected:latest.designated === invitation,...images});
      return {roomId:state.roomId,peerId:self.identity.id,invitation,stateId:state.stateId};
    },
    releaseSuccession({roomId,proof} = {}) {
      const entry = standbys.get(roomId);
      if (entry && succession.token(proof) && entry.self.tokenHash === succession.hash(proof)) standbys.delete(roomId);
    },
    async activateSuccession({roomId,stateId,proof} = {}) {
      running();
      pruneExpired();
      const active = replicas.get(roomId);
      const standby = standbys.get(roomId);
      const entry = standby?.state.stateId === stateId ? standby : active;
      succession.check(entry && entry.state.stateId === stateId && succession.token(proof) && entry.self.tokenHash === succession.hash(proof));
      const result = {roomId,peerId:entry.self.identity.id,invitation:entry.invitation};
      if (entry === active) return result;
      succession.check(entry.elected);
      succession.check(replicas.size < 32 || active);
      const replica = createPilotServer({accessKey:randomBytes(32).toString("base64url"),directMode:true,
        replica:{state:entry.state,peerId:result.peerId,assets:entry.assets,avatarAssets:entry.avatars}});
      replicas.set(roomId,{state:entry.state,self:entry.self,invitation:entry.invitation,pilot:replica});
      standbys.delete(roomId);
      if (active) await active.pilot.close();
      return result;
    },
    async connectInvite(text) {
      running();
      const invite = decodeInvite(text);
      for (const [key, route] of routes) if (route.invite.expiresAt <= Date.now()) disconnectInvite(key);
      if (pendingConnections >= 8) throw new Error("Há muitas conexões em andamento.");
      pendingConnections++;
      try {
        const existing = routes.get(findRoute(invite));
        const probe = await openRemote(invite, existing?.lifetime.signal);
        probe.close();
        const bridgePort = await ensureBridge();
        running();
        existing?.lifetime.signal.throwIfAborted();
        let accessKey = findRoute(invite);
        if (!accessKey && routes.size >= 64) throw new Error("Limite de conexões com salas atingido.");
        if (accessKey) routes.get(accessKey).invite = invite;
        else {
          accessKey = randomBytes(32).toString("base64url");
          routes.set(accessKey, {invite, clients:new Set(), checkpoints:new Map(), lifetime:new AbortController()});
        }
        const grantScope = createHash("sha256").update(invite.token).digest("hex");
        return {config:{signalUrl:"ws://127.0.0.1:" + bridgePort + "/signal", accessKey, direct:true,
          profileScope:["oleaf.direct", invite.fingerprint, invite.roomId, grantScope].join(".")},
          roomId:invite.roomId, code:invite.code, invitation:text};
      } finally { pendingConnections--; }
    },
    disconnectInvite,
    close() {
      stopped = true;
      closing ??= (async () => {
        for (const socket of sockets) socket.destroy();
        await Promise.allSettled([tlsListener, bridgeListener]);
        const waits = [];
        for (const server of servers) if (server.listening) waits.push(new Promise(resolve => server.close(resolve)));
        for (const socket of sockets) socket.destroy();
        for (const key of routes.keys()) disconnectInvite(key);
        await Promise.all([...waits, pilot.close(), ...[...replicas.values()].map(entry => entry.pilot.close())]);
        standbys.clear(); replicas.clear();
      })();
      return closing;
    },
  };
}
module.exports = {startDirectRuntime};

