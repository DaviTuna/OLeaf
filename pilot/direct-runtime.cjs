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
const {createPeerTunnel} = require('./peer-tunnel.cjs');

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
  const oldRooms=path.join(profilePath,'direct-rooms-v1.json');
  if(fs.existsSync(oldRooms))try{fs.copyFileSync(oldRooms,path.join(profilePath,'legacy-salas-direct.pre-050.json'),fs.constants.COPYFILE_EXCL);}catch(error){if(error.code!=='EEXIST')throw error;}
  const store=createPeerStore(profilePath);
  const pilot = createPilotServer({directMode:true, accessKey:identity.accessKey, port:0,
    storagePath:path.join(profilePath, "direct-rooms-v1.json"),
    onCheckpoint(state,proof,assets,avatars,isLocal){if(isLocal)store.remember(state,proof,[],{assets,avatars});},
    signOwner:(value,create)=>store.signOwner(value,create),
    onDeleted:record=>acceptDeletion(record,true)});
  for(const entry of store.entries())pilot.restoreRoomState(entry.state);
  for(const tomb of store.deletions())pilot.forgetRoom(tomb.record.roomId);
  const local = await pilot.start();
  const sockets = new Set(), servers = new Set(), routes = new Map();
  const standbys = new Map(), replicas = new Map();
  let tlsListener, bridgeListener, closing, stopped = false, pendingConnections = 0;
  let syncing=false;
  let syncCursor=0;
  const contactCursors=new Map();
  const resumes=new Map();
  const seenRequests=new Map();
  const virtualServers=new Map();
  const tunnel=createPeerTunnel({accept:acceptPeerStream});
  function servingForCode(code){
    const saved=store.entries().find(entry=>entry.state.room.code===code);
    if(!saved||store.deletion(saved.state.roomId))return;
    const source=replicas.get(saved.state.roomId)?.pilot??pilot;
    if(!source.hasRoom(saved.state.roomId))return;
    return {saved,source};
  }
  function upgradePeer(req,socket,head,scope){
    const fields=req.headers,roomId=fields['x-oleaf-room'];
    if(scope&&roomId!==scope){socket.destroy();return;}
    const cached=store.get(roomId),proof=fields['x-oleaf-membership'];
    const authorized=cached&&succession.token(proof)&&cached.state.members.some(m=>m.tokenHash===succession.hash(proof));
    const server=replicas.get(roomId)?.pilot??(pilot.hasRoom(roomId)?pilot:authorized?startReplica(cached):pilot);
    server.upgradeGuest(req,socket,head,{roomId,code:fields['x-oleaf-code'],token:fields['x-oleaf-grant'],expiresAt:Number(fields['x-oleaf-expiry']),membershipProof:proof});
  }
  function acceptPeerStream(meta,socket){
    if(stopped)return false;
    const room=meta.kind==='room'?servingForCode(meta.code):undefined;
    if(meta.kind==='room'&&!room)return false;
    const scope=room?.saved.state.roomId,key=scope??'identity';
    let server=virtualServers.get(key);
    if(!server){
      server=https.createServer({...headers,key:identity.key,cert:identity.cert,minVersion:'TLSv1.2',handshakeTimeout:4000},(req,res)=>{
        if(!scope){peerState(req,res);return;}
        const current=servingForCode(meta.code);
        if(req.method!=='GET'||req.url!=='/invite'||!current||current.saved.state.roomId!==scope){res.writeHead(404,{Connection:'close'}).end();return;}
        void(async()=>{
          try{
            const nonce=req.headers['x-oleaf-nonce'];
            if(typeof nonce!=='string'||!/^[a-f0-9]{32}$/.test(nonce))throw Error();
            const grant=current.source.roomGrant(scope,meta.code);if(!grant)throw Error();
            const bound=await ensureTLSListener();
            const invitation=encodeInvite({v:1,fingerprint:identity.fingerprint,endpoints:getEndpoints({...bound,advertisedHosts}),...grant});
            const coordinator=authority.seal({action:'rendezvous',nonce,roomId:scope,code:meta.code,fingerprint:identity.fingerprint,at:Date.now()},authority.memberKey(current.saved.proof));
            const body=JSON.stringify({invitation,authority:current.saved.state.authority,coordinator});res.writeHead(200,{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),Connection:'close'}).end(body);
          }catch{res.writeHead(403,{Connection:'close'}).end();}
        })();
      });
      server.on('tlsClientError',()=>{});
      server.on('upgrade',(req,stream,head)=>upgradePeer(req,stream,head,scope));
      virtualServers.set(key,server);
    }
    track(socket);server.emit('connection',socket);return true;
  }
  function acceptDeletion(record,origin=false){
    if(!store.remove(record))return;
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
    const hosted=createPilotServer({accessKey:randomBytes(32).toString('base64url'),directMode:true,
      replica:{state:entry.state,peerId:entry.selfId,assets:entry.assets,avatarAssets:entry.avatars,durable:true},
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
    req.on('data',chunk=>{bytes+=chunk.length;if(bytes>12*1024)req.destroy();else chunks.push(chunk);});
    req.on('end',()=>{void(async()=>{
      try{
        const request=JSON.parse(Buffer.concat(chunks)),{roomId,memberHash,deleted,nonce,at}=request;
        const entry=store.get(roomId),tomb=store.deletion(roomId),claim=entry?.state.members.find(m=>m.tokenHash===memberHash)??tomb?.claims.find(m=>m.tokenHash===memberHash);
        if(!claim?.publicKey||request.target!==identity.fingerprint||typeof nonce!=='string'||nonce.length!==32||!Number.isSafeInteger(at)||Math.abs(Date.now()-at)>30_000||seenRequests.has(nonce)||!authority.valid(request,claim.publicKey))throw Error();
        if(seenRequests.size>256)seenRequests.delete(seenRequests.keys().next().value);seenRequests.set(nonce,at);
        if(deleted){if(deleted.roomId!==roomId)throw Error();acceptDeletion(deleted);}
        const current=store.get(roomId),gone=store.deletion(roomId);
        const payload=gone?{deleted:gone.record}:{invitation:await ownContact(current),term:current.state.term,state:current.state,assets:current.assets,avatars:current.avatars,serving:replicas.has(roomId)||pilot.isServing(roomId)};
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
      server.on("upgrade", (req, socket, head) => {
        const fields = req.headers;
        const roomId=fields['x-oleaf-room'];
        const cached=store.get(roomId),proof=fields['x-oleaf-membership'];
        const authorized=cached&&succession.token(proof)&&cached.state.members.some(m=>m.tokenHash===succession.hash(proof));
        const server = replicas.get(roomId)?.pilot ?? (pilot.hasRoom(roomId)?pilot:authorized?startReplica(cached):pilot);
        server.upgradeGuest(req, socket, head, {
          roomId:fields["x-oleaf-room"], code:fields["x-oleaf-code"],
          token:fields["x-oleaf-grant"], expiresAt:Number(fields["x-oleaf-expiry"]),membershipProof:fields['x-oleaf-membership'],
        });
      });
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
    const stream=endpoint.peerId?await tunnel.dial(endpoint.peerId,{v:1,kind:'identity'},timeout,signal):undefined;
    const socket = tls.connect({...endpoint,...(stream?{socket:stream}:{}), minVersion:"TLSv1.2", rejectUnauthorized:false});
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
  async function openRemote(invite, signal, membershipProof, internetOnly=false) {
    if (invite.fingerprint === identity.fingerprint && tlsListener) {
      const bound = await tlsListener;
      const host = bound.host === "::" ? "::1" : bound.host === "0.0.0.0" ? "127.0.0.1" : bound.host;
      invite = {...invite,endpoints:[{host,port:bound.port}]};
    }
    const internet=tunnel.active&&invite.fingerprint!==identity.fingerprint;
    const remotePeer=invite.fingerprint!==identity.fingerprint;
    const endpoints=[...(internet?[{peerId:'oleaf-v1-node-'+invite.fingerprint}]:[]),...(internetOnly&&remotePeer?[]:invite.endpoints)];
    const end = performance.now() + (internet?18000:6500);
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
        const handshakeTimeout = Math.ceil(attemptEnd - performance.now());
        if (handshakeTimeout < 1) throw unavailable();
        const address = endpoint.peerId?'oleaf.invalid':isIP(endpoint.host) === 6 ? "[" + endpoint.host + "]" : endpoint.host;
        remote = new WebSocket("wss://" + address + ":" + (endpoint.port??443) + "/signal", {
          createConnection: () => secure, headers:{...guestHeaders(invite),...(membershipProof?{'x-oleaf-membership':membershipProof}:{})}, handshakeTimeout,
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
        const remote = await openRemote(route.invite, signal,route.proof,route.internetOnly);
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
            if(peerId&&msg.event==='succession'&&msg.data?.members?.some(m=>m.identity.id===peerId&&m.tokenHash===succession.hash(msg.proof))){
              store.remember(msg.data,msg.proof,[encodeInvite(route.invite,{allowExpired:true})]);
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
  async function queryPeer(text,entry,tomb,deadline=Date.now()+4500){
    const invite=decodeInvite(text,{allowExpired:true});if(invite.fingerprint===identity.fingerprint)return;
    if(invite.roomId!==(entry?.state.roomId??tomb?.record.roomId))return;
    const endpoints=tunnel.active?[{peerId:'oleaf-v1-node-'+invite.fingerprint},...invite.endpoints]:invite.endpoints;
    for(const endpoint of endpoints){
      if(stopped||Date.now()>=deadline)return;
      let socket;try{
        socket=await pin(endpoint,invite.fingerprint,Math.min(endpoint.peerId?3000:650,Math.max(1,deadline-Date.now())));
        const proof=entry?.proof??tomb.proof;
        const body=JSON.stringify(authority.seal({roomId:invite.roomId,target:invite.fingerprint,memberHash:succession.hash(proof),nonce:randomBytes(16).toString('hex'),at:Date.now(),...(tomb?{deleted:tomb.record}:{})},authority.memberKey(proof)));
        const response=await new Promise((resolve,reject)=>{
          let raw=Buffer.alloc(0);const timer=setTimeout(()=>{socket.destroy();reject(unavailable());},1200);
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
        if(response.deleted){if(response.deleted.roomId!==invite.roomId)throw Error('Resposta de outra sala.');acceptDeletion(response.deleted);return {deleted:true};}
        const contact=decodeInvite(response.invitation,{allowExpired:true});
        if(contact.roomId!==invite.roomId||contact.fingerprint!==invite.fingerprint)throw Error('Contato inválido.');
        if(entry&&response.state){if(response.state.roomId!==invite.roomId)throw Error('Resposta de outra sala.');const images=pilot.replicaAssets(response.state,response.assets,response.avatars,entry);store.remember(response.state,entry.proof,[response.invitation],images);pilot.adoptRoomState(response.state,images);replicas.get(invite.roomId)?.pilot.adoptRoomState(response.state,images);}
        if(!endpoint.peerId)response.invitation=encodeInvite({...contact,endpoints:[endpoint,...contact.endpoints.filter(e=>e.host!==endpoint.host||e.port!==endpoint.port)].slice(0,8)},{allowExpired:true});
        store.updateContacts(invite.roomId,[response.invitation]);return response;
      }catch{socket?.destroy();}
    }
  }
  async function savedRoute(roomId){
    const entry=store.get(roomId);if(!entry)throw Error('Esta sala não está salva ou foi excluída.');
    const available=[];
    const deadline=Date.now()+5500,seen=new Set(),contacts=entry.contacts.slice().reverse().filter(text=>{const key=decodeInvite(text,{allowExpired:true}).fingerprint;if(seen.has(key))return false;seen.add(key);return true;}).slice(0,8);
    for(let i=0;i<contacts.length&&Date.now()<deadline;i+=2){const peers=await Promise.all(contacts.slice(i,i+2).map(text=>queryPeer(text,entry,undefined,deadline)));if(store.deletion(roomId))throw Error('Esta sala foi excluída por quem a criou.');available.push(...peers.filter(peer=>peer?.invitation));}
    const current=store.get(roomId),self=await ownContact(current);available.push({invitation:self,term:current.state.term,serving:replicas.has(roomId)||pilot.isServing(roomId)});
    available.sort((a,b)=>Number(b.serving)-Number(a.serving)||(b.term-a.term)||decodeInvite(a.invitation,{allowExpired:true}).fingerprint.localeCompare(decodeInvite(b.invitation,{allowExpired:true}).fingerprint));
    const chosen=available[0];if(chosen.invitation===self&&!pilot.hasRoom(roomId))startReplica(current);
    return connect(chosen.invitation,current.proof);
  }
  async function connect(text,proof,internetOnly=false){
    const invite=decodeInvite(text,{allowExpired:!!proof});
    if(store.deletion(invite.roomId))throw Error('Esta sala foi excluída por quem a criou.');
    const probe=await openRemote(invite,undefined,proof,internetOnly);probe.close();const bridgePort=await ensureBridge();running();
    const accessKey=randomBytes(32).toString('base64url');if(routes.size>=64)throw Error('Limite de conexões atingido.');
    routes.set(accessKey,{invite,proof,internetOnly,clients:new Set(),checkpoints:new Map(),lifetime:new AbortController()});
    return {config:{signalUrl:'ws://127.0.0.1:'+bridgePort+'/signal',accessKey,direct:true,profileScope:['oleaf.direct',invite.fingerprint,invite.roomId,succession.hash(invite.token)].join('.')},roomId:invite.roomId,code:invite.code,invitation:text,...(proof?{resumeProof:proof}:{})};
  }
  async function discoverInternet(code,roomId){
    if(typeof code!=='string'||!/^[A-HJ-NP-Z2-9]{8}$/.test(code)||roomId!==undefined&&(typeof roomId!=='string'||roomId.length>64))throw Error('Código de sala inválido.');
    const stream=await tunnel.dial('oleaf-v1-room-'+code,{v:1,kind:'room',code},15000);
    const secure=tls.connect({socket:stream,rejectUnauthorized:false,minVersion:'TLSv1.2'});track(secure);
    const timer=setTimeout(()=>secure.destroy(unavailable()),6000);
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
      if(invite.fingerprint!==fingerprint||invite.code!==code||(roomId&&invite.roomId!==roomId)||signed?.room?.id!==invite.roomId||signed.room.code!==code||!authority.valid(signed,signed.publicKey))throw Error('O encontro respondeu com outra sala ou identidade inválida.');
      const cached=store.get(invite.roomId);
      if(store.deletion(invite.roomId))throw Error('Esta sala foi excluída por quem a criou.');
      if(cached&&(!authority.valid(signed,cached.state.authority.publicKey)||signed.room.ownerId!==cached.state.room.ownerId||signed.room.createdAt!==cached.state.room.createdAt))throw Error('A identidade de quem criou a sala mudou.');
      if(cached&&!authority.validRendezvous(response.coordinator,{nonce,fingerprint,roomId:invite.roomId,code},cached.state.members))throw Error('Não foi possível autenticar o coordenador desta sala.');
      return {text:response.invitation,proof:cached?.proof};
    }finally{clearTimeout(timer);secure.destroy();}
  }
  const syncTimer=setInterval(()=>{if(syncing||stopped)return;syncing=true;void(async()=>{
    try{const all=[...store.deletions().map(tomb=>({id:tomb.record.roomId,tomb,entry:undefined,contacts:tomb.contacts})),...store.entries().map(entry=>({id:entry.state.roomId,entry,tomb:undefined,contacts:entry.contacts}))];
      const offset=syncCursor%Math.max(1,all.length),jobs=[...all.slice(offset),...all.slice(0,offset)];
      const deadline=Date.now()+5500;
      for(let i=0;i<jobs.length&&Date.now()<deadline&&!stopped;i+=2)await Promise.all(jobs.slice(i,i+2).map(job=>{
        const cursor=contactCursors.get(job.id)??0;contactCursors.set(job.id,cursor+1);const text=job.contacts[cursor%job.contacts.length];return text?queryPeer(text,job.entry,job.tomb,deadline):undefined;
      }));syncCursor+=2;
    }
    finally{syncing=false;}
  })();},30_000);syncTimer.unref();
  if(store.entries().length||store.deletions().length)await ensureTLSListener();
  return {
    async internetInfo(){
      const info=await tunnel.info();running();
      return {...info,fingerprint:identity.fingerprint,rooms:store.entries().map(entry=>({roomId:entry.state.roomId,code:entry.state.room.code,serving:pilot.isServing(entry.state.roomId)||replicas.get(entry.state.roomId)?.pilot.isServing(entry.state.roomId)===true}))};
    },
    async connectInternet({code,roomId}={}){
      running();if(pendingConnections>=8)throw Error('Aguarde as conexões em andamento.');pendingConnections++;
      try{const found=await discoverInternet(code,roomId);return await connect(found.text,found.proof,true);}finally{pendingConnections--;}
    },
    async resumeLocalRoom(roomId){
      running();if(!store.get(roomId))throw Error('Esta sala não está salva ou foi excluída.');
      await ensureTLSListener();running();
      const entry=store.get(roomId);if(!entry)throw Error('Esta sala não está salva ou foi excluída.');
      const existing=replicas.get(roomId);
      if(!(existing?.pilot??pilot).isServing(roomId)){
        if(existing)replicas.delete(roomId);
        startReplica(entry);
        standbys.delete(roomId);
        if(existing)await existing.pilot.close();
      }
      return connect(await ownContact(entry),entry.proof);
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
    authorizeRoomMutation({roomId,op,input}={}){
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
    },
    listSavedRooms(){return store.entries().map(entry=>({...entry.state.room,code:entry.contacts.at(-1)??entry.state.room.code,selfId:entry.selfId,members:[],offline:true,visual:{...entry.state.room.visual,...Object.fromEntries(['image','banner'].flatMap(key=>entry.assets[entry.state.room.visual?.[key+'Id']]?[[key,entry.assets[entry.state.room.visual[key+'Id']]]]:[]))}}));},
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
      succession.check(replicas.size < 32 || active);
      const replica = createPilotServer({accessKey:randomBytes(32).toString("base64url"),directMode:true,
        replica:{state:entry.state,peerId:result.peerId,assets:entry.assets,avatarAssets:entry.avatars},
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

