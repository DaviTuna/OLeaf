"use strict";
const http = require("node:http");
const https = require("node:https");
const tls = require("node:tls");
const path = require("node:path");
const fs = require('node:fs');
const {isIP} = require("node:net");
const {once} = require("node:events");
const {createHash, randomBytes, timingSafeEqual} = require("node:crypto");
const {WebSocket, WebSocketServer} = require("ws");
const {createPilotServer,roomInput} = require("./server.cjs");
const {loadIdentity} = require("./direct-identity.cjs");
const {encodeInvite, decodeInvite, getEndpoints, parseAddress} = require("./direct-invite.cjs");
const succession = require("./succession.cjs");
const authority = require('./room-authority.cjs');
const {createPeerStore} = require('./peer-store.cjs');
const {createRoomImageSourceStore} = require('./room-image-sources.cjs');
const {createPeerTunnel} = require('./peer-tunnel.cjs');

const maxPayload = 2 * 1024 * 1024;
const preflightMs=2500,offerQueryMs=8000;
const contactsPerBatch=4;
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
  const oldRooms=path.join(profilePath,'direct-rooms-v1.json');
  if(fs.existsSync(oldRooms))try{fs.copyFileSync(oldRooms,path.join(profilePath,'legacy-salas-direct.pre-050.json'),fs.constants.COPYFILE_EXCL);}catch(error){if(error.code!=='EEXIST')throw error;}
  const store=createPeerStore(profilePath);
  const imageSources=createRoomImageSourceStore(profilePath);
  const pilot = createPilotServer({directMode:true,persistentHost:true,beforeMembership:preflight,
    canAdmitRoom:id=>!pendingPrimaryClaims.has(id), accessKey:identity.accessKey, port:0,
    storagePath:path.join(profilePath, "direct-rooms-v1.json"),
    onCheckpoint(state,proof,assets,avatars,isLocal){if(isLocal)store.remember(state,proof,[],{assets,avatars});},
    signOwner:(value,create)=>store.signOwner(value,create),
    onDeleted:record=>acceptDeletion(record,true)});
  for(const entry of store.entries()){
    const updated=store.certifyKnownMember(entry.state.roomId,succession.hash(entry.proof));
    pilot.restoreRoomState((updated??entry).state,updated??entry);
  }
  for(const tomb of store.deletions())pilot.forgetRoom(tomb.record.roomId);
  // Presence created here cannot confirm which coordinator survived our restart.
  // Only a successful public election clears the restored shared room's claim.
  const pendingPrimaryClaims=new Set(store.entries().filter(({state})=>pilot.hasRoom(state.roomId) &&
    state.members.some(member=>member.identity.id!==state.room.ownerId)).map(({state})=>state.roomId));
  const local = await pilot.start();
  const sockets = new Set(), servers = new Set(), routes = new Map();
  const standbys = new Map(), replicas = new Map();
  let tlsListener, bridgeListener, closing, stopped = false, pendingConnections = 0;
  let syncing=false;
  let syncCursor=0;
  const contactCursors=new Map();
  const resumes=new Map();
  const preflights=new Map(),upstreams=new Map();
  const legacyEligibility=new Map();
  const seenRequests=new Map();
  const virtualServers=new Map();
  const tunnel=createPeerTunnel({accept:acceptPeerStream});
  function forCode(code){return store.entries().find(entry=>entry.state.room.code===code);}
  function admissionFor(entry){return authority.admissionPath(entry.state,authority.memberPublic(entry.proof));}
  function replicaSigner(entry){
    const memberKey=authority.memberKey(entry.proof);
    const original=new Set(entry.state.members.map(m=>m.tokenHash));
    return value=>{
      if(original.has(value.tokenHash)||value.memberId===entry.state.room.ownerId)return;
      const current=store.get(entry.state.roomId);
      if(current&&authority.verifiedPath(admissionFor(current),current.state.authority?.publicKey,current.state.room,current.state.ownerTokenHash))return authority.seal(value,memberKey);
    };
  }
  async function offer(entry,source,nonce){
    const {roomId,room}=entry.state,grant=source.roomGrant(roomId,room.code);
    if(!grant)throw unavailable();
    const bound=await ensureTLSListener();
    const invitation=encodeInvite({v:1,fingerprint:identity.fingerprint,endpoints:getEndpoints({...bound,advertisedHosts}),...grant});
    const coordinator=authority.seal({action:'rendezvous',nonce,roomId,code:room.code,fingerprint:identity.fingerprint,at:Date.now()},authority.memberKey(entry.proof));
    return {invitation,authority:entry.state.authority,coordinator,admission:admissionFor(entry)};
  }
  async function upgradePeer(req,socket,head,scope){
    const fields=req.headers,roomId=fields['x-oleaf-room'];
    if(scope&&roomId!==scope){socket.destroy();return;}
    const existingProof=fields['x-oleaf-existing-membership'];
    const cached=store.get(roomId),proof=existingProof??fields['x-oleaf-membership'];
    const authorized=cached&&succession.token(proof)&&cached.state.members.some(m=>m.tokenHash===succession.hash(proof));
    let server=replicas.get(roomId)?.pilot??pilot;
    const credentials={roomId,code:fields['x-oleaf-code'],token:fields['x-oleaf-grant'],expiresAt:Number(fields['x-oleaf-expiry']),membershipProof:proof};
    if(cached&&(authorized||server.validGrant(credentials))){
      try{
        const {available}=await preflight(roomId);
        if(socket.destroyed||!store.get(roomId))throw unavailable();
        server=replicas.get(roomId)?.pilot??pilot;
        if(!server.isServing(roomId)&&authorized){
          if(existingProof!==undefined)throw unavailable();
          if(available.some(peer=>peer.serving)||await liveUpstream(roomId))throw unavailable();
          server=startReplica(store.get(roomId));
        }
      }catch{socket.destroy();return;}
    }
    if(needsPublicClaim(roomId,server) || (existingProof!==undefined&&(!server.isServing(roomId)||!store.get(roomId)))){socket.destroy();return;}
    server.upgradeGuest(req,socket,head,credentials);
  }
  function acceptPeerStream(meta,socket){
    if(stopped)return false;
    const room=meta.kind==='room'?forCode(meta.code):undefined;
    if(meta.kind==='room'&&!room)return false;
    const scope=room?.state.roomId,key=scope??'identity';
    let server=virtualServers.get(key);
    if(!server){
      server=https.createServer({...headers,key:identity.key,cert:identity.cert,minVersion:'TLSv1.2',handshakeTimeout:4000},(req,res)=>{
        if(!scope){peerState(req,res);return;}
        if(req.method!=='GET'||req.url!=='/invite'||forCode(meta.code)?.state.roomId!==scope){res.writeHead(404,{Connection:'close'}).end();return;}
        void(async()=>{
          try{
            const nonce=req.headers['x-oleaf-nonce'];
            if(typeof nonce!=='string'||!/^[a-f0-9]{32}$/.test(nonce))throw Error();
            const result=await rendezvousOffer(scope,nonce);
            const body=JSON.stringify(result);res.writeHead(200,{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),Connection:'close'}).end(body);
          }catch{res.writeHead(403,{Connection:'close'}).end();}
        })();
      });
      server.on('tlsClientError',()=>{});
      server.on('upgrade',(req,stream,head)=>{void upgradePeer(req,stream,head,scope).catch(()=>stream.destroy());});
      virtualServers.set(key,server);
    }
    track(socket);server.emit('connection',socket);return true;
  }
  function acceptDeletion(record,origin=false){
    if(!store.remove(record))return;
    legacyEligibility.delete(record.roomId);
    virtualServers.get(record.roomId)?.close();virtualServers.delete(record.roomId);
    if(origin)return;
    pilot.forgetRoom(record.roomId);standbys.delete(record.roomId);
    const active=replicas.get(record.roomId);replicas.delete(record.roomId);
    if(active)void active.pilot.close();
  }
  function startReplica(entry){
    const id=entry.state.roomId;
    if(store.deletion(id))throw Error('Esta sala foi excluída por quem a criou.');
    if(replicas.has(id))return replicas.get(id).pilot;
    const hosted=createPilotServer({accessKey:randomBytes(32).toString('base64url'),directMode:true,persistentHost:true,beforeMembership:preflight,
      replica:{state:entry.state,peerId:entry.selfId,assets:entry.assets,avatarAssets:entry.avatars,durable:true,signAdmission:replicaSigner(entry)},
      onCheckpoint(state,_proof,assets,avatars){store.remember(state,entry.proof,[],{assets,avatars});},onDeleted:record=>acceptDeletion(record,true)});
    const invitation=encodeInvite({v:1,fingerprint:identity.fingerprint,endpoints:getEndpoints({host:host??'::',port:store.port,advertisedHosts}),...entry.state.grant},{allowExpired:true});
    replicas.set(id,{state:entry.state,self:entry.state.members.find(m=>m.tokenHash===succession.hash(entry.proof)),invitation,pilot:hosted});return hosted;
  }
  async function ownContact(entry){
    const bound=await ensureTLSListener();
    return encodeInvite({v:1,fingerprint:identity.fingerprint,endpoints:getEndpoints({...bound,advertisedHosts}),...entry.state.grant},{allowExpired:true});
  }
  async function peerState(req,res){
    if(req.method!=='POST'||req.url!=='/room-state'){res.writeHead(404,{Connection:'close'}).end();return;}
    let bytes=0,chunks=[];
    req.on('data',chunk=>{bytes+=chunk.length;if(bytes>24*1024)req.destroy();else chunks.push(chunk);});
    req.on('end',()=>{void(async()=>{
      try{
        const request=JSON.parse(Buffer.concat(chunks)),{roomId,memberHash,deleted,nonce,at}=request;
        const entry=store.get(roomId),tomb=store.deletion(roomId),claim=entry?.state.members.find(m=>m.tokenHash===memberHash)??tomb?.claims.find(m=>m.tokenHash===memberHash);
        const path=request.admission,leaf=Array.isArray(path)?path.at(-1):undefined;
        const room=entry?.state.room??{id:roomId,ownerId:tomb?.record.ownerId};
        const certified=leaf?.tokenHash===memberHash&&authority.verifiedPath(path,entry?.state.authority?.publicKey??tomb?.record.publicKey,room,entry?.state.ownerTokenHash);
        const signer=certified?leaf.memberKey:claim?.publicKey;
        if(!signer||(path?.length&&!certified)||request.target!==identity.fingerprint||typeof nonce!=='string'||nonce.length!==32||!Number.isSafeInteger(at)||Math.abs(Date.now()-at)>30_000||seenRequests.has(nonce)||!authority.valid(request,signer))throw Error();
        if(seenRequests.size>256)seenRequests.delete(seenRequests.keys().next().value);seenRequests.set(nonce,at);
        if(deleted){if(deleted.roomId!==roomId)throw Error();acceptDeletion(deleted);}
        if(certified&&entry&&!deleted&&!claim?.admission){
          const updated=store.admitPath(roomId,path);
          (replicas.get(roomId)?.pilot??pilot).adoptAdmissions(updated.state);
        }
        if(entry&&!deleted&&claim&&!claim.admission){
          const upgraded=store.certifyKnownMember(roomId,memberHash);
          if(upgraded)pilot.adoptAdmissions(upgraded.state);
        }
        const wantsOffer=typeof request.offerNonce==='string'&&/^[a-f0-9]{32}$/.test(request.offerNonce);
        // Ordinary contact reads must be able to answer each other during an
        // election. Only an actual offer waits for the destination's preflight.
        if(wantsOffer&&store.get(roomId)){
          try{await preflight(roomId);}catch(error){if(!store.deletion(roomId))throw error;}
        }
        const current=store.get(roomId),gone=store.deletion(roomId),source=replicas.get(roomId)?.pilot??pilot;
        const payload=gone?{deleted:gone.record}:{
          invitation:await ownContact(current),term:current.state.term,activeMembers:source.activeMembers(roomId),serving:source.isServing(roomId),
          needsPublicClaim:needsPublicClaim(roomId,source),
          ...(request.needAdmission?{recipientAdmission:authority.admissionPath(current.state,signer)}:{}),
          ...(request.view==='routes'?{}:{state:current.state,assets:current.assets,avatars:current.avatars}),
        };
        if(wantsOffer&&payload.serving&&!payload.needsPublicClaim)payload.offer=await offer(current,source,request.offerNonce);
        const text=JSON.stringify(payload);res.writeHead(200,{'Content-Type':'application/json','Content-Length':Buffer.byteLength(text),Connection:'close'}).end(text);
      }catch{res.writeHead(403,{Connection:'close'}).end();}
    })();});
  }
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
        peerState));
      server.on("upgrade",(req,socket,head)=>{void upgradePeer(req,socket,head).catch(()=>socket.destroy());});
      let listenHost = host ?? "::";
      let bound;
      try { bound = await listen(server, listenHost, port || store.port || 0); }
      catch (error) {
        if(error.code==='EADDRINUSE'&&!port){bound=await listen(server,listenHost,0);}
        else {
        if (host || !["EAFNOSUPPORT", "EADDRNOTAVAIL"].includes(error.code)) throw error;
        running(); listenHost = "0.0.0.0"; bound = await listen(server, listenHost, port||store.port||0);
        }
      }
      store.setPort(bound);
      return {host: listenHost, port: bound};
    })().catch(error => { tlsListener = undefined; throw error; });
    return tlsListener;
  }

  async function pin(endpoint, fingerprint, timeout, signal) {
    running();
    signal?.throwIfAborted();
    // The invitation's SHA256 pin is the trust anchor for this single connection.
    // No HTTP upgrade, grant, name or other application bytes are written before verification.
    const deadline=performance.now()+timeout;
    const stream=endpoint.peerId?await tunnel.dial(endpoint.peerId,{v:1,kind:'identity'},timeout,signal):undefined;
    const socket = tls.connect({...endpoint,...(stream?{socket:stream}:{}), minVersion:"TLSv1.2", rejectUnauthorized:false});
    track(socket);
    if (signal) {
      const abort = () => socket.destroy();
      signal.addEventListener("abort", abort, {once:true});
      socket.once("close", () => signal.removeEventListener("abort", abort));
    }
    const timer = setTimeout(() => socket.destroy(unavailable()), Math.max(1,deadline-performance.now()));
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
  async function openRemote(invite, signal, membershipProof, internetOnly=false,deadline=Infinity,existingOnly=false,preferred) {
    if (invite.fingerprint === identity.fingerprint && tlsListener) {
      const bound = await tlsListener;
      const host = bound.host === "::" ? "::1" : bound.host === "0.0.0.0" ? "127.0.0.1" : bound.host;
      invite = {...invite,endpoints:[{host,port:bound.port}]};
    }
    const internet=tunnel.active&&invite.fingerprint!==identity.fingerprint;
    const remotePeer=invite.fingerprint!==identity.fingerprint;
    const endpoints=[...(internet?[{peerId:'oleaf-v1-node-'+invite.fingerprint}]:[]),...(internetOnly&&remotePeer?[]:invite.endpoints)];
    if(preferred){
      const i=endpoints.findIndex(e=>e.peerId===preferred.peerId&&e.host===preferred.host&&e.port===preferred.port);
      if(i>0)endpoints.unshift(endpoints.splice(i,1)[0]);
    }
    const end = Math.min(deadline,performance.now() + (internet?18000:6500));
    for (let i = 0; i < endpoints.length; i++) {
      running();
      signal?.throwIfAborted();
      const remaining = end - performance.now();
      if (remaining <= 0 || (!membershipProof&&invite.expiresAt <= Date.now())) break;
      const endpoint = endpoints[i];
      const timeout = Math.max(1, Math.min(endpoint.peerId?12000:4000, Math.floor(remaining / (endpoints.length - i))));
      const attemptEnd = performance.now() + timeout;
      let secure, remote;
      try {
        secure = await pin(endpoint, invite.fingerprint, timeout, signal);
        signal?.throwIfAborted();
        // A verified destination may be reconciling its own contacts before
        // accepting the upgrade. Keep that work inside the overall dial limit.
        const now=performance.now();
        const handshakeTimeout=Math.ceil(Math.min(end-now,Math.max(attemptEnd-now,preflightMs+500)));
        if (handshakeTimeout < 1) throw unavailable();
        const address = endpoint.peerId?'oleaf.invalid':isIP(endpoint.host) === 6 ? "[" + endpoint.host + "]" : endpoint.host;
        remote = new WebSocket("wss://" + address + ":" + (endpoint.port??443) + "/signal", {
          createConnection: () => secure, headers:{...guestHeaders(invite),...(membershipProof?{[existingOnly?'x-oleaf-existing-membership':'x-oleaf-membership']:membershipProof}:{})}, handshakeTimeout,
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
        if (i === endpoints.length - 1 && (/identidade TLS/.test(error.message)||error.code?.startsWith('PEER_'))) throw error;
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
        if (first?.op !== "hello" || !route || route.revoked || (!route.proof&&route.invite.expiresAt <= Date.now())) {
          client.close(1008, "Convite inválido"); return;
        }
        route.clients.add(client);
        const signal = AbortSignal.any([lifetime.signal, route.lifetime.signal]);
        const probe=route.probe;
        route.probe=undefined;
        clearTimeout(route.probeTimer);
        const remote = probe?.readyState===WebSocket.OPEN ? probe :
          await openRemote(route.invite,signal,route.proof,route.internetOnly,Infinity,route.existingOnly,route.preferred);
        if (client.readyState !== WebSocket.OPEN || signal.aborted) { remote.terminate(); return; }
        upstream = remote;
        upstreams.set(remote,route);
        let peerId, proofHash;
        upstream.once("close", (code, reason) => {
          upstreams.delete(remote);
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
            if(peerId&&msg.event==='succession'&&msg.data?.members?.some(m=>m.identity.id===peerId&&m.tokenHash===succession.hash(msg.proof))){
              const sourceContact=encodeInvite(route.invite,{allowExpired:true});
              store.remember(msg.data,msg.proof,[sourceContact],{},sourceContact);
            }
            if(msg.event==='roomDeleted')acceptDeletion(msg.data);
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
      if (!route.internetOnly && !route.proof && route.invite.token === invite.token && route.invite.fingerprint === invite.fingerprint) return key;
    }
  }
  function disconnectInvite(accessKey) {
    const route = routes.get(accessKey);
    if (!route) return;
    routes.delete(accessKey);
    route.lifetime.abort();
    clearTimeout(route.probeTimer);
    route.probe?.terminate();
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
    for (const [id, entry] of replicas) if (!store.get(id)&&!entry.pilot.validGrant(entry.state.grant)) {
      replicas.delete(id);
      void entry.pilot.close().catch(() => {});
    }
  }
  async function queryPeer(text,entry,tomb,deadline=Date.now()+4500,offerNonce,internetOnly=false,view='full',preferred){
    const invite=decodeInvite(text,{allowExpired:true});if(invite.fingerprint===identity.fingerprint)return;
    if(invite.roomId!==(entry?.state.roomId??tomb?.record.roomId))return;
    const endpoints=[...(tunnel.active?[{peerId:'oleaf-v1-node-'+invite.fingerprint}]:[]),...(internetOnly?[]:invite.endpoints)];
    if(preferred){
      const index=endpoints.findIndex(e=>e.peerId===preferred.peerId&&e.host===preferred.host&&e.port===preferred.port);
      if(index>0)endpoints.unshift(endpoints.splice(index,1)[0]);
    }
    for(const [index,endpoint] of endpoints.entries()){
      if(stopped||Date.now()>=deadline)return;
      const remaining=deadline-Date.now();
      // Reserve a connection + TLS + response window for each remaining pin.
      // A stalled public rendezvous must leave time for direct addresses.
      const fairShare=remaining/(endpoints.length-index);
      const allowance=preferred&&index===0?Math.max(fairShare,remaining/2):fairShare;
      const attemptEnd=Date.now()+Math.max(1,Math.floor(allowance));
      let socket;try{
        socket=await pin(endpoint,invite.fingerprint,Math.min(endpoint.peerId?3000:650,Math.max(1,attemptEnd-Date.now())));
        const proof=entry?.proof??tomb.proof;
        const admission=entry?admissionFor(entry):undefined;
        const body=JSON.stringify(authority.seal({roomId:invite.roomId,target:invite.fingerprint,memberHash:succession.hash(proof),nonce:randomBytes(16).toString('hex'),at:Date.now(),view,...(entry?{admission,needAdmission:!admission.length}:{}),...(offerNonce?{offerNonce}:{}),...(tomb?{deleted:tomb.record}:{})},authority.memberKey(proof)));
        const response=await new Promise((resolve,reject)=>{
          let raw=Buffer.alloc(0);const timer=setTimeout(()=>{socket.destroy();reject(unavailable());},Math.max(1,Math.min(offerNonce?5000:1200,attemptEnd-Date.now())));
          const finish=()=>{clearTimeout(timer);socket.destroy();};
          socket.on('error',error=>{finish();reject(error);});
          socket.on('close',()=>{finish();reject(unavailable());});
          socket.on('data',chunk=>{raw=Buffer.concat([raw,chunk]);if(raw.length>2*1024*1024){finish();reject(unavailable());return;}
            const index=raw.indexOf('\r\n\r\n');if(index<0)return;
            const head=raw.subarray(0,index).toString();if(!/^HTTP\/1\.[01] 200 /m.test(head)){finish();reject(unavailable());return;}
            const length=Number(/content-length:\s*(\d+)/i.exec(head)?.[1]);
            if(Number.isInteger(length)&&raw.length>=index+4+length){try{const value=JSON.parse(raw.subarray(index+4,index+4+length));finish();resolve(value);}catch(error){finish();reject(error);}}
          });
          const host=endpoint.peerId?'oleaf.invalid':isIP(endpoint.host)===6?'['+endpoint.host+']':endpoint.host;
          socket.write('POST /room-state HTTP/1.1\r\nHost: '+host+':'+(endpoint.port??443)+'\r\nContent-Type: application/json\r\nContent-Length: '+Buffer.byteLength(body)+'\r\nConnection: close\r\n\r\n'+body);
        });
        if(response.deleted){
          if(response.deleted.roomId!==invite.roomId)throw Error('Resposta de outra sala.');
          const signed=response.deleted,state=entry?.state;
          if(state&&signed.action==='delete'&&signed.ownerId===state.room.ownerId&&signed.createdAt===state.room.createdAt&&authority.valid(signed,state.authority?.publicKey)){
            try{acceptDeletion(signed);}catch(error){error.pendingDeletion=true;throw error;}
          }else acceptDeletion(signed);
          return {deleted:true};
        }
        const contact=decodeInvite(response.invitation,{allowExpired:true});
        if(contact.roomId!==invite.roomId||contact.fingerprint!==invite.fingerprint)throw Error('Contato inválido.');
        if(entry&&response.recipientAdmission?.length){
          const leaf=response.recipientAdmission.at(-1);
          if(leaf.memberKey!==authority.memberPublic(entry.proof)||leaf.tokenHash!==succession.hash(entry.proof)||leaf.memberId!==entry.selfId)throw Error('Admissão de outra identidade.');
          const updated=store.admitPath(invite.roomId,response.recipientAdmission);
          (replicas.get(invite.roomId)?.pilot??pilot).adoptAdmissions(updated.state);
        }
        if(entry&&response.state){
          const incoming=response.state,local=store.get(invite.roomId);
          if(!local||incoming.roomId!==invite.roomId||incoming.room?.id!==invite.roomId||incoming.room.ownerId!==local.state.room.ownerId||
            incoming.room.createdAt!==local.state.room.createdAt||!authority.valid(incoming.authority,local.state.authority?.publicKey)||
            authority.canonical(incoming.authority.room)!==authority.canonical(incoming.room))throw Error('Resposta de outra sala.');
          // Member rosters from a contact are not a source of authority. Only
          // import signed metadata here. Missing members present their own path.
          if(incoming.room.updatedAt>=local.state.room.updatedAt){
            const next={...local.state,room:incoming.room,authority:incoming.authority};next.stateId=succession.stateId(next);
            const images=pilot.replicaAssets(next,response.assets,response.avatars,local);
            if(next.stateId!==local.state.stateId||Object.keys(images.assets).some(id=>!local.assets[id])||Object.keys(images.avatars).some(id=>!local.avatars[id])){
              store.remember(next,local.proof,[response.invitation],images);
              (replicas.get(invite.roomId)?.pilot??pilot).adoptRoomState(next,images);
            }
          }
        }
        if(!endpoint.peerId)response.invitation=encodeInvite({...contact,endpoints:[endpoint,...contact.endpoints.filter(e=>e.host!==endpoint.host||e.port!==endpoint.port)].slice(0,8)},{allowExpired:true});
        store.updateContacts(invite.roomId,[response.invitation]);return {...response,via:endpoint};
      }catch(error){socket?.destroy();if(error.pendingDeletion)throw error;}
    }
  }
  function needsPublicClaim(id,source){
    return source===pilot && pendingPrimaryClaims.has(id);
  }
  async function contactRoutes(roomId){
    const entry=store.get(roomId);if(!entry)throw Error('Esta sala não está salva ou foi excluída.');
    const available=[];
    const seen=new Set([identity.fingerprint]),contacts=entry.contacts.filter(text=>{const key=decodeInvite(text,{allowExpired:true}).fingerprint;if(seen.has(key))return false;seen.add(key);return true;});
    const deadline=Date.now()+preflightMs;
    for(let i=0;i<contacts.length;i+=contactsPerBatch){
      running();
      const remainingBatches=Math.ceil((contacts.length-i)/contactsPerBatch);
      const batchDeadline=Date.now()+Math.max(1,Math.floor((deadline-Date.now())/remainingBatches));
      const peers=await Promise.all(contacts.slice(i,i+contactsPerBatch).map(text=>queryPeer(text,entry,undefined,batchDeadline,undefined,false,'routes')));
      if(store.deletion(roomId))throw Error('Esta sala foi excluída por quem a criou.');
      available.push(...peers.filter(peer=>peer?.invitation));
    }
    const current=store.get(roomId),self=await ownContact(current),source=replicas.get(roomId)?.pilot??pilot;
    available.push({invitation:self,term:current.state.term,activeMembers:source.activeMembers(roomId),serving:source.isServing(roomId),needsPublicClaim:needsPublicClaim(roomId,source)});
    available.sort((a,b)=>Number((b.activeMembers??0)>0)-Number((a.activeMembers??0)>0)||Number(b.serving)-Number(a.serving)||(b.term-a.term)||Number(b.invitation!==self)-Number(a.invitation!==self)||decodeInvite(a.invitation,{allowExpired:true}).fingerprint.localeCompare(decodeInvite(b.invitation,{allowExpired:true}).fingerprint));
    return {available,current,self};
  }
  function preflight(roomId){
    if(!preflights.has(roomId)){
      const work=contactRoutes(roomId).finally(()=>preflights.delete(roomId));
      preflights.set(roomId,work);
    }
    return preflights.get(roomId);
  }
  function responds(socket){
    return new Promise(resolve=>{
      if(socket.readyState!==WebSocket.OPEN){resolve(false);return;}
      const nonce=randomBytes(16);
      const done=value=>{clearTimeout(timer);socket.off('pong',pong);socket.off('close',closed);resolve(value);};
      const closed=()=>done(false),pong=data=>{if(data.equals(nonce))done(true);};
      const timer=setTimeout(closed,900);socket.on('pong',pong);socket.once('close',closed);
      try{socket.ping(nonce,err=>{if(err)closed();});}catch{closed();}
    });
  }
  async function rendezvousOffer(roomId,nonce){
    const {available,self}=await preflight(roomId);
    const current=store.get(roomId);if(!current)throw unavailable();
    const active=available.find(peer=>peer.serving&&!peer.needsPublicClaim);
    if(active&&active.invitation!==self){
      const result=(await queryPeer(active.invitation,current,undefined,Date.now()+offerQueryMs,nonce,false,'routes',active.via))?.offer;
      if(!result||store.deletion(roomId))throw unavailable();
      const target=decodeInvite(result.invitation);
      if(target.fingerprint!==decodeInvite(active.invitation,{allowExpired:true}).fingerprint||!validOffer(result,current,nonce,target.fingerprint))throw unavailable();
      const alias=authority.seal({action:'redirect',roomId,nonce,from:identity.fingerprint,to:target.fingerprint,invitation:succession.hash(result.invitation)},authority.memberKey(current.proof));
      return {...result,alias,aliasAdmission:admissionFor(store.get(roomId))};
    }
    if(!active&&await liveUpstream(roomId))throw unavailable();
    const source=replicas.get(roomId)?.pilot??pilot;
    const result=await offer(current,source.isServing(roomId)?source:startReplica(current),nonce);
    if(source===pilot)pendingPrimaryClaims.delete(roomId);
    return result;
  }
  async function liveUpstream(roomId){
    const sources=[...upstreams].filter(([,route])=>route.invite.roomId===roomId&&route.invite.fingerprint!==identity.fingerprint);
    return (await Promise.all(sources.map(([socket])=>responds(socket)))).some(Boolean);
  }
  async function savedRoute(roomId){
    const {available,current,self}=await preflight(roomId);
    const chosen=available[0];
    if(!chosen.serving&&await liveUpstream(roomId))throw unavailable();
    if(chosen.invitation!==self){
      await queryPeer(chosen.invitation,current,undefined);
      if(!store.get(roomId))throw unavailable();
    }
    if(chosen.invitation===self&&!pilot.hasRoom(roomId))startReplica(current);
    return connect(chosen.invitation,current.proof);
  }
  async function connect(text,proof,internetOnly=false,deadline=Infinity,existingOnly=false,preferred){
    const invite=decodeInvite(text,{allowExpired:!!proof});
    if(store.deletion(invite.roomId))throw Error('Esta sala foi excluída por quem a criou.');
    if(proof&&internetOnly&&invite.fingerprint!==identity.fingerprint){
      await queryPeer(text,store.get(invite.roomId),undefined,Date.now()+Math.min(4500,deadline-performance.now()),undefined,true,'routes');
      if(store.deletion(invite.roomId))throw Error('Esta sala foi excluída por quem a criou.');
    }
    const probe=await openRemote(invite,undefined,proof,internetOnly,deadline,existingOnly,preferred);
    try{
      const bridgePort=await ensureBridge();running();
      const accessKey=randomBytes(32).toString('base64url');if(routes.size>=64)throw Error('Limite de conexões atingido.');
      const route={invite,proof,internetOnly,existingOnly,preferred,clients:new Set(),checkpoints:new Map(),lifetime:new AbortController()};
      if(existingOnly){
        // The first HELLO consumes this exact pinned socket. An unused route
        // drops it promptly and a later connection performs a fresh upgrade.
        route.probe=probe;
        route.probeTimer=setTimeout(()=>{route.probe=undefined;probe.terminate();},1000);
        route.probeTimer.unref();
      }else probe.close();
      routes.set(accessKey,route);
      return {config:{signalUrl:'ws://127.0.0.1:'+bridgePort+'/signal',accessKey,direct:true,profileScope:['oleaf.direct',invite.fingerprint,invite.roomId,succession.hash(invite.token)].join('.')},roomId:invite.roomId,code:invite.code,invitation:text,...(proof?{resumeProof:proof}:{})};
    }catch(error){probe.terminate();throw error;}
  }
  function trustedMembers(path,signed,cached){
    if(path?.length)return authority.verifiedPath(path,signed.publicKey,signed.room,cached?.state.ownerTokenHash)?[{publicKey:path.at(-1).memberKey}]:[];
    return cached?.state.members??[];
  }
  function validOffer(result,cached,nonce,fingerprint){
    const signed=result.authority;
    if(!signed||!authority.valid(signed,cached?.state.authority?.publicKey??signed.publicKey))return false;
    const members=trustedMembers(result.admission,signed,cached);
    return authority.validRendezvous(result.coordinator,{nonce,fingerprint,roomId:signed.room.id,code:signed.room.code},members);
  }
  async function discoverInternet(code,roomId,deadline){
    if(typeof code!=='string'||!/^[A-HJ-NP-Z2-9]{8}$/.test(code)||roomId!==undefined&&(typeof roomId!=='string'||roomId.length>64))throw Error('Código de sala inválido.');
    const stream=await tunnel.dial('oleaf-v1-room-'+code,{v:1,kind:'room',code},Math.min(15000,deadline-performance.now()));
    const secure=tls.connect({socket:stream,rejectUnauthorized:false,minVersion:'TLSv1.2'});track(secure);
    const timer=setTimeout(()=>secure.destroy(unavailable()),Math.max(1,Math.min(deadline-performance.now(),preflightMs+offerQueryMs+1500)));
    try{
      await once(secure,'secureConnect');
      const fingerprint=createHash('sha256').update(secure.getPeerCertificate().raw).digest('hex');
      const nonce=randomBytes(16).toString('hex');
      const response=await new Promise((resolve,reject)=>{
        let raw=Buffer.alloc(0);
        secure.on('error',reject);secure.on('close',()=>reject(unavailable()));
        secure.on('data',chunk=>{
          raw=Buffer.concat([raw,chunk]);if(raw.length>128*1024){reject(unavailable());secure.destroy();return;}
          const end=raw.indexOf('\r\n\r\n');if(end<0)return;
          const head=raw.subarray(0,end).toString(),length=Number(/content-length:\s*(\d+)/i.exec(head)?.[1]);
          if(!/^HTTP\/1\.[01] 200 /m.test(head)||!Number.isSafeInteger(length)||length>64*1024){reject(unavailable());secure.destroy();return;}
          if(raw.length>=end+4+length)try{resolve(JSON.parse(raw.subarray(end+4,end+4+length)));}catch{reject(unavailable());}
        });
        secure.write('GET /invite HTTP/1.1\r\nHost: oleaf.invalid\r\nx-oleaf-nonce: '+nonce+'\r\nConnection: close\r\n\r\n');
      });
      const invite=decodeInvite(response.invitation),signed=response.authority;
      if(invite.code!==code||(roomId&&invite.roomId!==roomId)||signed?.room?.id!==invite.roomId||signed.room.code!==code||!authority.valid(signed,signed.publicKey))throw Error('O encontro respondeu com outra sala ou identidade inválida.');
      const cached=store.get(invite.roomId);
      if(store.deletion(invite.roomId))throw Error('Esta sala foi excluída por quem a criou.');
      if(cached&&(!authority.valid(signed,cached.state.authority.publicKey)||signed.room.ownerId!==cached.state.room.ownerId||signed.room.createdAt!==cached.state.room.createdAt))throw Error('A identidade de quem criou a sala mudou.');
      if(invite.fingerprint!==fingerprint){
        const alias=response.alias,members=trustedMembers(response.aliasAdmission,signed,cached);
        if(alias?.action!=='redirect'||alias.roomId!==invite.roomId||alias.nonce!==nonce||alias.from!==fingerprint||alias.to!==invite.fingerprint||
          alias.invitation!==succession.hash(response.invitation)||!members.some(m=>m.publicKey===alias.publicKey)||!authority.valid(alias,alias.publicKey))throw Error('Redirecionamento de sala inválido.');
      }
      if((cached||response.admission?.length||invite.fingerprint!==fingerprint)&&!validOffer(response,cached,nonce,invite.fingerprint))throw Error('Não foi possível autenticar o coordenador desta sala.');
      return {text:response.invitation,proof:cached?.proof};
    }finally{clearTimeout(timer);secure.destroy();}
  }
  const syncTimer=setInterval(()=>{if(syncing||stopped)return;syncing=true;void(async()=>{
    try{const all=[...store.deletions().map(tomb=>({id:tomb.record.roomId,tomb,entry:undefined,contacts:tomb.contacts})),...store.entries().map(entry=>({id:entry.state.roomId,entry,tomb:undefined,contacts:entry.contacts}))];
      const offset=syncCursor%Math.max(1,all.length),jobs=[...all.slice(offset),...all.slice(0,offset)];
      const deadline=Date.now()+5500;
      for(let i=0;i<jobs.length&&Date.now()<deadline&&!stopped;i+=2)await Promise.all(jobs.slice(i,i+2).map(job=>{
        const cursor=contactCursors.get(job.id)??0;contactCursors.set(job.id,cursor+1);const text=job.contacts[cursor%job.contacts.length];return text?queryPeer(text,job.entry,job.tomb,deadline).catch(()=>{}):undefined;
      }));syncCursor+=2;
    }
    finally{syncing=false;}
  })();},30_000);syncTimer.unref();
  if(store.entries().length||store.deletions().length)await ensureTLSListener();
  function authorizeRoomMutation({roomId,op,input}={}){
    const entry=store.get(roomId);if(!entry||entry.selfId!==entry.state.room.ownerId)throw Error('Somente quem criou a sala pode fazer isso.');
    const previous=entry.state.room;
    if(op==='remove')return store.signOwner({action:'delete',roomId,ownerId:previous.ownerId,createdAt:previous.createdAt,deletedAt:Date.now()});
    if(op!=='update')throw Error('Alteração inválida.');
    const fields=roomInput({...input,capacity:input?.capacity??previous.capacity});
    if(fields.visual){const visual={...fields.visual};for(const key of ['image','banner']){
      if(visual[key]===null){delete visual[key];delete visual[key+'Id'];}
      else if(visual[key]){visual[key+'Id']=succession.hash(visual[key]);delete visual[key];}
    }fields.visual=visual;}
    return store.signOwner({action:'room',room:{...previous,...fields,updatedAt:Math.max(Date.now(),previous.updatedAt+1)}});
  }
  function savedRoom(entry){return {...entry.state.room,code:entry.contacts.at(-1)??entry.state.room.code,selfId:entry.selfId,members:[],offline:true,visual:{...entry.state.room.visual,...Object.fromEntries(['image','banner'].flatMap(key=>entry.assets[entry.state.room.visual?.[key+'Id']]?[[key,entry.assets[entry.state.room.visual[key+'Id']]]]:[]))}};}
  return {
    async readImageSource(crop){running();return imageSources.read(crop);},
    async saveImageSource(input){running();imageSources.save(input);},
    async internetInfo(){
      const info=await tunnel.info();running();
      if(store.entries().length)await ensureTLSListener();running();
      const serving=id=>(replicas.get(id)?.pilot??pilot).isServing(id);
      const legacy=store.entries().filter(entry=>!serving(entry.state.roomId)&&!admissionFor(entry).length);
      // Check one old profile room per poll. An idle uncertified alias cannot
      // authenticate a redirect to a fresh visitor until it recovers its proof.
      const next=legacy.sort((a,b)=>(legacyEligibility.get(a.state.roomId)?.at??0)-(legacyEligibility.get(b.state.roomId)?.at??0))[0];
      if(next&&Date.now()-(legacyEligibility.get(next.state.roomId)?.at??0)>=4000){
        const id=next.state.roomId;
        try{
          const {available,self}=await preflight(id);
          legacyEligibility.set(id,{at:Date.now(),eligible:!available.some(peer=>peer.serving&&peer.invitation!==self)});
        }catch{legacyEligibility.delete(id);}
      }
      return {...info,fingerprint:identity.fingerprint,rooms:store.entries().map(entry=>({
        roomId:entry.state.roomId,code:entry.state.room.code,serving:serving(entry.state.roomId),
        eligible:serving(entry.state.roomId)||!!admissionFor(entry).length||legacyEligibility.get(entry.state.roomId)?.eligible===true,
      }))};
    },
    async connectInternet({code,roomId}={}){
      running();if(pendingConnections>=8)throw Error('Aguarde as conexões em andamento.');pendingConnections++;
      const deadline=performance.now()+40000;
      try{const found=await discoverInternet(code,roomId,deadline);return await connect(found.text,found.proof,true,deadline);}finally{pendingConnections--;}
    },
    async resumeExistingRoom(roomId){
      for(let attempt=0;attempt<2;attempt++){
        const {available,current}=await preflight(roomId);
        const host=available.find(peer=>peer.serving && !peer.needsPublicClaim &&
          (peer.needsPublicClaim===false || peer.activeMembers!==0));
        if(!host){
          if(await liveUpstream(roomId)||!store.get(roomId))throw unavailable();
          running();
          // Eligibility permits a public claim. Only its winner may promote.
          legacyEligibility.set(roomId,{at:Date.now(),eligible:true});
          return null;
        }
        try{return await connect(host.invitation,current.proof,false,Infinity,true,host.via);}
        catch(error){if(attempt||stopped||store.deletion(roomId))throw error;}
      }
    },
    async resumeLocalRoom(roomId){
      running();if(!store.get(roomId))throw Error('Esta sala não está salva ou foi excluída.');
      await ensureTLSListener();running();
      const entry=store.get(roomId);if(!entry)throw Error('Esta sala não está salva ou foi excluída.');
      const resolved=await rendezvousOffer(roomId,randomBytes(16).toString('hex'));
      const electedHere=decodeInvite(resolved.invitation).fingerprint===identity.fingerprint;
      return connect(resolved.invitation,entry.proof,false,Infinity,electedHere);
    },
    migrateLegacy(proofs){
      if(store.migrationDone)return null;
      if(!Array.isArray(proofs)||proofs.length>32||!proofs.every(succession.token))throw Error('Credenciais de migração inválidas.');
      for(const name of ['legacy-salas-0.4.5.json','oleaf-pilot-rooms.json']){
        const file=path.join(profilePath,name);if(!fs.existsSync(file))continue;
        if(fs.statSync(file).size>4*1024*1024)throw Error('Arquivo legado grande demais.');
        const saved=JSON.parse(fs.readFileSync(file,'utf8'));
        if(Array.isArray(saved.rooms))saved.rooms=saved.rooms.filter(room=>!store.deletion(room.id));
        const result=pilot.importOwnedLegacy(saved,proofs);if(result){store.markMigrated();return result;}
      }
      return null;
    },
    authorizeRoomMutation,
    updateSavedRoom({roomId,input}={}){
      running();
      const signed=authorizeRoomMutation({roomId,op:'update',input}),entry=store.get(roomId);
      const supplied={};
      for(const key of ['image','banner']){
        const value=input?.visual?.[key],id=signed.room.visual?.[key+'Id'];
        if(value)supplied[id]=value;
        else if(id&&(id!==entry.state.room.visual?.[key+'Id']||!entry.assets[id]))throw Error('Esta imagem não pertence à sala.');
      }
      const state={...entry.state,room:signed.room,authority:signed,revision:entry.state.revision+1};
      state.stateId=succession.stateId(state);
      const images=pilot.replicaAssets(state,supplied,entry.avatars,entry);
      // Commit first: a failed disk write must leave both the cache and live view unchanged.
      store.remember(state,entry.proof,[],images);
      pilot.adoptRoomState(state,images);replicas.get(roomId)?.pilot.adoptRoomState(state,images);
      return savedRoom(store.get(roomId));
    },
    listSavedRooms(){return store.entries().map(savedRoom);},
    resumeSavedRoom(roomId){if(!resumes.has(roomId)){const task=savedRoute(roomId).finally(()=>resumes.delete(roomId));resumes.set(roomId,task);}return resumes.get(roomId);},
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
      store.remember(state,proof,[invitation,encodeInvite(source.invite,{allowExpired:true})],images);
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
      const {available,self}=await preflight(roomId);
      const activeHost=available.some(peer=>peer.serving&&peer.activeMembers>0&&peer.invitation!==self);
      succession.check(!activeHost&&store.get(roomId)&&standbys.get(roomId)===standby);
      if(!entry.state.delegated)succession.check(!await liveUpstream(roomId));
      succession.check(replicas.size < 32 || active);
      const replica = createPilotServer({accessKey:randomBytes(32).toString("base64url"),directMode:true,persistentHost:true,beforeMembership:preflight,
        replica:{state:entry.state,peerId:result.peerId,assets:entry.assets,avatarAssets:entry.avatars,signAdmission:replicaSigner(store.get(roomId))},
        onCheckpoint(state,_proof,assets,avatars){const saved=store.get(roomId);if(saved)store.remember(state,saved.proof,[],{assets,avatars});},onDeleted:record=>acceptDeletion(record,true)});
      replicas.set(roomId,{state:entry.state,self:entry.self,invitation:entry.invitation,pilot:replica});
      standbys.delete(roomId);
      if (active) await active.pilot.close();
      return result;
    },
    async connectInvite(text) {
      running();
      const invite = decodeInvite(text);
      if(store.deletion(invite.roomId))throw Error('Esta sala foi excluída por quem a criou.');
      for (const [key, route] of routes) if (!route.proof&&!route.clients.size&&route.invite.expiresAt <= Date.now()) disconnectInvite(key);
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
      clearInterval(syncTimer);
      closing ??= (async () => {
        await tunnel.close();
        for(const server of virtualServers.values())server.close();virtualServers.clear();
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

