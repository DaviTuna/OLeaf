"use strict";

const { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } = require("node:crypto");
const fs = require("node:fs");
const { dirname } = require("node:path");
const { createServer } = require("node:http");
const { WebSocket, WebSocketServer } = require("ws");
const succession = require("./succession.cjs");
const authority = require("./room-authority.cjs");

const roomAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const roomKinds = new Set(["screen", "cinema", "focus"]);
const defaultIceServers = [
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:stun.l.google.com:19302" },
];
const maxConnections = 32;
const maxRooms = 32;
const maxSessions = 128;
const maxPayload = 2 * 1024 * 1024;
const maxBufferedBytes = 2 * 1024 * 1024;
const authTimeout = 6_000;
const heartbeatInterval = 15_000;
const retention = 30 * 60_000;

class PilotError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function requireValue(value, code, message) {
  if (!value) throw new PilotError(code, message);
}

function record(value) {
  return value && typeof value === "object" && !Array.isArray(value);
}

function clean(value) {
  return typeof value === "string" ? value.normalize("NFC").trim().replace(/\s+/g, " ") : "";
}

function validText(value, limit) {
  return typeof value === "string" && value.length <= limit && !/[\u0000-\u001f\u007f]/u.test(value);
}

function digest(value) {
  return createHash("sha256").update(value).digest();
}

function identityName(value) {
  const name = clean(value);
  requireValue(name && validText(name, 40), "INVALID_NAME", "Use entre 1 e 40 caracteres para seu nome.");
  const initials = name.split(" ").slice(0, 2).map((word) => [...word][0]).join("").toLocaleUpperCase("pt-BR");
  return { name, initials };
}

function roomInput(value) {
  requireValue(record(value), "INVALID_REQUEST", "Confira os dados da sala.");
  const name = clean(value.name);
  const description = typeof value.description === "string" ? value.description.trim() : "";
  requireValue(name.length >= 3 && validText(name, 40), "INVALID_NAME", "Use entre 3 e 40 caracteres para o nome.");
  requireValue(description.length <= 160, "INVALID_DESCRIPTION", "Use até 160 caracteres na descrição.");
  requireValue(roomKinds.has(value.kind), "INVALID_KIND", "Escolha um tipo de sala.");
  requireValue(value.capacity === undefined || value.capacity === maxConnections || Number.isInteger(value.capacity) && value.capacity >= 2 && value.capacity <= 6, "INVALID_CAPACITY", "Escolha uma capacidade entre 2 e 6 pessoas.");
  return { name, description, kind: value.kind, capacity: value.capacity ?? maxConnections,
    ...(value.visual === undefined ? {} : {visual: roomVisual(value.visual)}) };
}

function roomVisual(value) {
  requireValue(record(value), "INVALID_VISUAL", "Confira as imagens da sala.");
  const result = {};
  if (value.color !== undefined) {
    requireValue(typeof value.color === "string" && /^#[a-f0-9]{6}$/i.test(value.color), "INVALID_VISUAL", "Escolha uma cor válida.");
    result.color = value.color.toUpperCase();
  }
  if (value.icon !== undefined) {
    requireValue(roomKinds.has(value.icon), "INVALID_VISUAL", "Escolha um ícone válido.");
    result.icon = value.icon;
  }
  for (const key of ["image", "banner"]) if (value[key] !== undefined) {
    const data = value[key], max = key === "image" ? 32*1024 : 384*1024;
    if (data === null) {result[key]=null;continue;}
    const match = typeof data === "string" && /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
    requireValue(match && data.length <= Math.ceil(max/3)*4+40, "INVALID_VISUAL", "A imagem da sala é grande demais.");
    const bytes = Buffer.from(match[2], "base64"), format = match[1];
    const valid = format === "png" ? bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : format === "jpeg" ? bytes[0]===255 && bytes[1]===216 && bytes[2]===255 : bytes.toString("ascii",0,4)==="RIFF" && bytes.toString("ascii",8,12)==="WEBP";
    requireValue(valid && bytes.length > 0 && bytes.length <= max && bytes.toString("base64")===match[2], "INVALID_VISUAL", "A imagem da sala é inválida.");
    result[key]=data;
  }
  for (const key of ["imageId", "bannerId"]) if(value[key] !== undefined) {
    requireValue(typeof value[key] === "string" && /^[a-f0-9]{64}$/.test(value[key]), "INVALID_VISUAL", "A referência da imagem é inválida.");
    result[key]=value[key];
  }
  if(value.bannerFraming!==undefined){
    const f=value.bannerFraming;
    requireValue(record(f)&&Object.keys(f).length===3&&["x","y","zoom"].every(key=>Number.isFinite(f[key]))&&f.x>=0&&f.x<=1&&f.y>=0&&f.y<=1&&f.zoom>=1&&f.zoom<=4,"INVALID_VISUAL","O enquadramento do banner é inválido.");
    result.bannerFraming={x:f.x,y:f.y,zoom:f.zoom};
  }
  return result;
}

function avatarData(value) {
  if (value === null) return null;
  const match = typeof value === "string" && /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  requireValue(match && value.length <= 44_000, "INVALID_AVATAR", "Use uma foto PNG, JPEG ou WebP de até 32 KB.");
  const bytes = Buffer.from(match[2], "base64");
  const signature = match[1] === "png" ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : match[1] === "jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
    : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  requireValue(bytes.length > 0 && bytes.length <= 32 * 1024 && bytes.toString("base64") === match[2] && signature, "INVALID_AVATAR", "Use uma foto PNG, JPEG ou WebP de até 32 KB.");
  return value;
}

function replicaAssets(state, suppliedImages, suppliedAvatars, cached) {
  const fields = roomInput(state.room);
  requireValue(fields.visual?.image === undefined && fields.visual?.banner === undefined &&
    Number.isSafeInteger(state.room.createdAt) && Number.isSafeInteger(state.room.updatedAt),
    "INVALID_VISUAL", "Os dados da sala são inválidos.");
  const assets = {}, avatars = {};
  for (const key of ["image","banner"]) {
    const id = fields.visual?.[key + "Id"];
    if (!id) continue;
    const value = suppliedImages?.[id] === undefined ? cached?.assets?.[id] : suppliedImages[id];
    if (value === undefined) continue;
    const data = roomVisual({[key]:value})[key];
    requireValue(data && succession.hash(data) === id, "INVALID_VISUAL", "A imagem da sala é inválida.");
    assets[id] = data;
  }
  for (const {identity} of state.members) {
    identityName(identity.name);
    const id = identity.avatarId;
    if (!id || !/^[a-f0-9]{64}$/.test(id)) continue;
    const value = suppliedAvatars?.[id] === undefined ? cached?.avatars?.[id] : suppliedAvatars[id];
    if (value === undefined) continue;
    const data = avatarData(value);
    requireValue(data && succession.hash(data) === id, "INVALID_AVATAR", "A foto é inválida.");
    avatars[id] = data;
  }
  return {assets,avatars};
}

function roomCode(value) {
  const code = typeof value === "string" && value.length <= 64 ? value.trim().replace(/[\s-]/g, "").toUpperCase() : "";
  requireValue(/^[A-HJ-NP-Z2-9]{8}$/.test(code), "INVALID_CODE", "Confira o código: são 8 letras ou números.");
  return code;
}

function signalPayload(kind, payload) {
  const code = "INVALID_SIGNAL";
  const message = "O sinal recebido é inválido.";
  requireValue(record(payload), code, message);
  if (kind === "offer" || kind === "answer") {
    requireValue(payload.type === kind && typeof payload.sdp === "string" && payload.sdp.length && Buffer.byteLength(payload.sdp) <= 96 * 1024, code, message);
    return { type: kind, sdp: payload.sdp };
  }
  requireValue(kind === "ice", code, message);
  const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = payload;
  requireValue(typeof candidate === "string" && Buffer.byteLength(candidate) <= 4 * 1024
    && (sdpMid == null || validText(sdpMid, 256))
    && (sdpMLineIndex == null || (Number.isInteger(sdpMLineIndex) && sdpMLineIndex >= 0 && sdpMLineIndex <= 65535))
    && (usernameFragment == null || validText(usernameFragment, 256)), code, message);
  const ice = { candidate, sdpMid, sdpMLineIndex, usernameFragment };
  requireValue(Buffer.byteLength(JSON.stringify(ice)) <= 4 * 1024, code, message);
  return ice;
}

function normalizeIceServers(iceServers) {
  if (!Array.isArray(iceServers) || iceServers.length < 1 || iceServers.length > 12) throw new Error("Configuração ICE inválida.");
  return iceServers.map((entry) => {
    const urls = Array.isArray(entry?.urls) ? entry.urls : [entry?.urls];
    if (!urls.length || urls.length > 12 || urls.some((url) => !validText(url, 512) || !/^(stun|stuns|turn|turns):[^\s]+$/i.test(url))) {
      throw new Error("Configuração ICE inválida.");
    }
    const { username, credential } = entry;
    const turn = urls.some((url) => /^turns?:/i.test(url));
    if ((username !== undefined && !validText(username, 512))
      || (credential !== undefined && !validText(credential, 512))
      || (turn && (!username || !credential))) {
      throw new Error("Credenciais ICE inválidas.");
    }
    return { urls: Array.isArray(entry.urls) ? [...urls] : urls[0], username, credential };
  });
}

function allowedOrigin(origin) {
  return origin === undefined || /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(origin);
}

function rateLimit(burst, refillPerSecond) {
  let tokens = burst;
  let updatedAt = performance.now();
  return () => {
    const now = performance.now();
    tokens = Math.min(burst, tokens + (now - updatedAt) * refillPerSecond / 1_000);
    updatedAt = now;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

function createPilotServer({ accessKey, iceServers = defaultIceServers, host = "127.0.0.1", port = 1471, storagePath, directMode = false, persistentHost = false, replica, beforeMembership, canAdmitRoom, onCheckpoint, onDeleted, signOwner } = {}) {
  if (!validText(accessKey, 256) || !accessKey.trim()) throw new Error("Configure uma chave de acesso para o piloto.");
  if (!["127.0.0.1", "localhost", "::1"].includes(host) || !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("Configure um endereço de loopback e uma porta válidos.");
  }
  const keyHash = digest(accessKey);
  const configuredIce = directMode ? [] : normalizeIceServers(iceServers);
  const grants = new Map();
  const health = JSON.stringify({
    ok: true,
    protocol: 1,
    turn: configuredIce.some(({ urls }) => [urls].flat().some((url) => /^turns?:/i.test(url))),
  });
  const rooms = new Map();
  const roomsByCode = new Map();
  const sessions = new Map();
  const avatars = new Map();
  const roomAssets = new Map();
  const limitInvitations = rateLimit(64, 2);
  let revision = 0;
  let ghostTimer;
  let savedIdentities = new Map();
  if (storagePath) {
    let contents;
    try { contents = fs.readFileSync(storagePath, "utf8"); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
    if (contents !== undefined) {
      try {
        const saved = JSON.parse(contents);
        if (saved.version !== 1 || !Array.isArray(saved.rooms) || !Array.isArray(saved.identities) || !record(saved.assets)) throw Error();
        const ids = new Set();
        for (const { tokenHash, id, knownRooms } of saved.identities) {
          if (!/^[a-f0-9]{64}$/.test(tokenHash) || !validText(id, 64) || !id || ids.has(id) ||
              savedIdentities.has(tokenHash) || !Array.isArray(knownRooms)) throw Error();
          savedIdentities.set(tokenHash, { id, knownRooms });
          ids.add(id);
        }
        for (const fields of saved.rooms) {
          roomInput(fields);
          if (!validText(fields.id, 64) || !fields.id || rooms.has(fields.id) || roomCode(fields.code) !== fields.code ||
              roomsByCode.has(fields.code) || !ids.has(fields.ownerId) || !Number.isFinite(fields.createdAt) || !Number.isFinite(fields.updatedAt)) throw Error();
          for (const key of ["image", "banner"]) {
            if (fields.visual?.[key] !== undefined) throw Error();
            const id = fields.visual?.[key + "Id"];
            if (!id) continue;
            const data = saved.assets[id];
            roomVisual({ [key]: data });
            if (digest(data).toString("hex") !== id) throw Error();
            roomAssets.set(id, data);
          }
          const room = { fields, members: new Set(), emptySince: null };
          rooms.set(fields.id, room);
          roomsByCode.set(fields.code, room);
        }
        for (const { knownRooms } of savedIdentities.values()) if (knownRooms.some(id => !rooms.has(id))) throw Error();
      } catch (cause) { throw new Error("O arquivo de salas do piloto está inválido. Restaure uma cópia para continuar.", { cause }); }
    }
  }

  // Commit the proposed durable state before changing memberships or broadcasting.
  function persistRoom(session, fields, remove = false) {
    if (!storagePath || session.grant) return;
    const identities = new Map(savedIdentities);
    const tokenHash = digest(session.token).toString("hex");
    const roomFields = new Map([...rooms].map(([id, room]) => [id, room.fields]));
    if (remove) {
      roomFields.delete(fields.id);
      for (const [key, identity] of identities) {
        const knownRooms = identity.knownRooms.filter(id => id !== fields.id);
        if (knownRooms.length) identities.set(key, { ...identity, knownRooms });
        else identities.delete(key);
      }
    } else {
      roomFields.set(fields.id, fields);
      identities.set(tokenHash, { id: session.identity.id, knownRooms: [...new Set([...session.knownRooms, fields.id])] });
    }
    const assets = {};
    for (const { visual } of roomFields.values()) {
      for (const id of [visual?.imageId, visual?.bannerId]) if (id) assets[id] = roomAssets.get(id);
    }
    const data = JSON.stringify({ version: 1, rooms: [...roomFields.values()], assets,
      identities: [...identities].map(([tokenHash, identity]) => ({ tokenHash, ...identity })) });
    const temp = storagePath + "." + randomUUID() + ".tmp";
    fs.mkdirSync(dirname(storagePath), { recursive: true, mode: 0o700 });
    const fd = fs.openSync(temp, "wx", 0o600);
    try {
      try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(temp, storagePath);
    } finally { fs.rmSync(temp, { force: true }); }
    savedIdentities = identities;
  }

  const server = createServer({ maxHeaderSize: 8192, requestTimeout: 10_000, headersTimeout: 10_000 }, (request, response) => {
    if (request.url !== "/health" || request.method !== "GET") {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(health);
  });
  server.maxConnections = maxConnections * 2;
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload, closeTimeout: 2_000 });

  function upgrade(request, socket, head, grant) {
    let rejection;
    if (request.url !== "/signal") rejection = "404 Not Found";
    else if (!allowedOrigin(request.headers.origin)) rejection = "403 Forbidden";
    else if (wss.clients.size >= maxConnections) rejection = "503 Service Unavailable";
    if (rejection) {
      socket.end(`HTTP/1.1 ${rejection}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      ws.directGrant = grant;
      wss.emit("connection", ws);
    });
  }
  server.on("upgrade", (request, socket, head) => upgrade(request, socket, head));

  function validGrant({roomId, code, token, expiresAt}) {
    if(arguments[0].membershipProof){
      const room=rooms.get(roomId),proof=arguments[0].membershipProof;
      if(!succession.token(proof))return;
      const claim=room?.knownMembers?.get(succession.hash(proof))??replica?.claims?.get(succession.hash(proof));
      if(room&&room.fields.code===code&&succession.token(proof)&&claim)return {roomId,code,token,expiresAt:Number.MAX_SAFE_INTEGER,membershipProof:proof};
      return;
    }
    const grant = grants.get(roomId);
    return grant && grant.code === code && grant.expiresAt === expiresAt && grant.expiresAt > Date.now()
      && validText(token, 64) && timingSafeEqual(digest(token), digest(grant.token)) ? grant : undefined;
  }

  function send(socket, value) {
    if (socket?.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > maxBufferedBytes) {
      socket.terminate();
      return;
    }
    socket.send(JSON.stringify(value), (error) => {
      if (error) socket.terminate();
    });
  }

  function roomRecord(room) {
    const members = [...room.members].map((member) => ({ ...member.identity, connectionId: member.connectionId, ...member.media.get(room.fields.id) }));
    return { ...room.fields, members };
  }
  function storeRoomVisual(input, previous = {}) {
    if (!input.visual) return input;
    const visual = {...input.visual};
    for (const key of ["image", "banner"]) if (visual[key]) {
      const data = visual[key], id = digest(data).toString("hex");
      roomAssets.set(id, data); visual[key + "Id"] = id; delete visual[key];
    } else if(visual[key] === null) {
      delete visual[key];delete visual[key + "Id"];
    } else if(visual[key + "Id"]) {
      requireValue(visual[key + "Id"] === previous[key + "Id"] && roomAssets.has(visual[key + "Id"]), "INVALID_VISUAL", "Esta imagem não pertence à sala.");
    }
    // Retain assets referenced by rooms, plus the about-to-be-saved version.
    const retained = new Set([...rooms.values()].flatMap(r=>[r.fields.visual?.imageId,r.fields.visual?.bannerId]));
    retained.add(visual.imageId);retained.add(visual.bannerId);
    for (const id of roomAssets.keys()) if (!retained.has(id)) roomAssets.delete(id);
    return {...input, visual};
  }

  function list(session) {
    return [...session.knownRooms].map((id) => rooms.get(id)).filter(Boolean)
      .sort((left, right) => right.fields.createdAt - left.fields.createdAt).map(roomRecord);
  }

  function snapshot(session) {
    return { rooms: list(session), activeRoomId: session.activeRoomId, joinedRoomIds: [...session.joinedRooms], revision };
  }

  function sendAvatars(session) {
    const ids = new Set([session.identity.avatarId, ...list(session).flatMap(room => room.members.map(member => member.avatarId))]);
    for (const id of ids) if (id && avatars.has(id) && !session.sentAvatars.has(id)) {
      send(session.socket, { event: "avatar", data: { id, avatarUrl: avatars.get(id) } });
      session.sentAvatars.add(id);
        if (session.sentAvatars.size > 256) session.sentAvatars.delete(session.sentAvatars.values().next().value);
    }
  }

  function collectAvatars() {
    const retained = new Set([...sessions.values()].map(session => session.identity.avatarId));
    if (replica) for (const room of rooms.values()) for (const member of room.members) retained.add(member.identity.avatarId);
    for (const id of avatars.keys()) if (!retained.has(id)) avatars.delete(id);
  }

  function markViewers(room, changed) {
    room.idleDelivery = undefined;
    for (const session of sessions.values()) {
      if (session.knownRooms.has(room.fields.id)) changed.add(session);
    }
  }

  function roomProof(session, roomId) {
    return session.roomProof ?? createHmac("sha256",session.token).update("oleaf-room:" + roomId).digest("base64url");
  }

  function roomCheckpoint(room) {
    if (!directMode) return;
    if (room.delegated) return room.delegated;
    const roomId = room.fields.id, grant = directMode ? issueGrant(roomId,room.fields.code) : grants.get(roomId);
    if (!grant || grant.expiresAt <= Date.now()) return;
    const coordinatorId = room.coordinatorId ?? room.fields.ownerId;
    const entries = [...room.members];
    const ownerSession = [...sessions.values()].find(s => !s.grant && s.socket?.readyState === WebSocket.OPEN &&
      s.identity.id === room.fields.ownerId && s.knownRooms.has(roomId));
    const idleOwner = ownerSession && !room.members.has(ownerSession);
    if (!entries.some(m => m.identity.id === coordinatorId) && !idleOwner && !replica?.durable && !(persistentHost && [...(room.knownMembers?.values()??[])].some(m=>m.identity.id===coordinatorId))) return;
    const present = entries.map(m => ({identity:{...m.identity},connectionId:m.connectionId,
      media:{...m.media.get(roomId)},tokenHash:m.tokenHash ?? succession.hash(roomProof(m,roomId)),publicKey:m.publicKey??(m.ghost?undefined:authority.memberPublic(roomProof(m,roomId)))}));
    room.knownMembers ??= new Map();
    // Durable ownership is not live presence. Preserve the owner's proof for
    // locally created rooms even before their first explicit entry.
    if (idleOwner) {
      const tokenHash = succession.hash(roomProof(ownerSession,roomId));
      room.knownMembers.set(tokenHash,{identity:{...ownerSession.identity},connectionId:ownerSession.connectionId,
        media:{},tokenHash,publicKey:authority.memberPublic(roomProof(ownerSession,roomId))});
    }
    for(const member of present)room.knownMembers.set(member.tokenHash,member);
    const members=[...room.knownMembers.values()].map(m=>present.find(p=>p.tokenHash===m.tokenHash)??{...m,media:{}});
    const ownerTokenHash = room.ownerTokenHash ?? members.find(m => m.identity.id === room.fields.ownerId)?.tokenHash;
    if (!ownerTokenHash) return;
    if (!room.authority && signOwner && ownerSession) room.authority = signOwner({action:'room',room:room.fields},true);
    room.admissions??=new Map();
    for(const member of members){
      if(!member.publicKey||!room.authority)continue;
      const existing=room.admissions.get(member.tokenHash);
      if(existing){member.admission=existing;continue;}
      const value={action:'admit',roomId,memberId:member.identity.id,tokenHash:member.tokenHash,memberKey:member.publicKey};
      // Only the creator can certify an old roster. A successor certifies new
      // admissions it witnessed, using its own owner-rooted membership.
      const cert=signOwner?signOwner(value):replica?.signAdmission?.(value);
      if(cert){room.admissions.set(member.tokenHash,cert);member.admission=cert;}
    }
    const data = {v:1,roomId,term:room.term ?? 1,coordinatorId,ownerTokenHash,revision,
      room:room.fields,grant,members,candidates:[]};
    if(room.authority)data.authority=room.authority;
    data.stateId = succession.stateId(data);
    for (const [peerId, invitation] of room.ready ?? []) {
      if (!members.some(m => m.identity.id === peerId)) continue;
      data.candidates.push({peerId, invitation});
      if (Buffer.byteLength(JSON.stringify(data)) > 126 * 1024) { data.candidates.pop(); break; }
    }
    // Map order preserves the first acknowledged successor until it leaves.
    if (data.candidates.length) data.successorId = data.candidates[0].peerId;
    return data;
  }

  function broadcast(changed) {
    if (closing) return;
    const checkpoints = new Map();
    for (const session of changed) {
      if (session.socket?.readyState === WebSocket.OPEN) {
        sendAvatars(session);
        send(session.socket, { event: "snapshot", data: snapshot(session) });
        if (directMode) for (const id of session.knownRooms) {
          const room = rooms.get(id);
          if (!room || (!room.members.has(session) && room.fields.ownerId !== session.identity.id)) continue;
          // An empty room has one recipient. Skip crypto, disk and delivery until
          // its room state, owner's connection/profile, or invitation changes.
          const idle = !room.members.size && !session.grant && !room.delegated;
          const grant = idle ? issueGrant(id,room.fields.code) : undefined;
          const profile = idle ? JSON.stringify(session.identity) : undefined;
          const last = room.idleDelivery;
          if (idle && last?.connectionId === session.connectionId && last.profile === profile &&
              last.grant === grant && last.fields === room.fields) continue;
          if (!checkpoints.has(id)) checkpoints.set(id, roomCheckpoint(room));
          const data = checkpoints.get(id);
          if (data) {
            onCheckpoint?.(data,roomProof(session,id),Object.fromEntries(roomAssets),Object.fromEntries(avatars),!session.grant);
            send(session.socket, {event:"succession",data,proof:roomProof(session,id)});
            if (idle) room.idleDelivery = {connectionId:session.connectionId,profile,grant,fields:room.fields};
          }
        }
      }
    }
  }

  function delegateIfReady(session, roomId) {
    const room = rooms.get(roomId);
    if (!room || session.identity.id !== (room.coordinatorId ?? room.fields.ownerId)) return;
    const plan = roomCheckpoint(room);
    if (plan?.successorId) room.delegated = {...plan,delegated:true,revision:revision + 1};
  }

  function checkMoved(room) {
    if (!room.delegated) return;
    const moved = new PilotError("ROOM_MOVED", "A sala está em outro coordenador.");
    moved.redirectInvitation = room.delegated.candidates[0].invitation;
    throw moved;
  }

  function leave(session, changed, roomId = session.activeRoomId) {
    const room = rooms.get(roomId);
    session.lastRoomIds.delete(roomId);
    session.joinedRooms.delete(roomId);
    session.media.delete(roomId);
    if (session.activeRoomId === roomId) session.activeRoomId = [...session.joinedRooms].at(-1) ?? null;
    changed.add(session);
    if (!room) return;
    room.ready?.delete(session.identity.id);
    room.members.delete(session);
    if (!room.members.size) room.emptySince = Date.now();
    markViewers(room, changed);
  }

  function checkCoordinator(room) {
    requireValue(!canAdmitRoom || canAdmitRoom(room.fields.id), "COORDINATOR_PENDING", "Aguarde a confirmação de quem hospeda esta sala.");
  }

  function join(session, room, changed) {
    if (session.joinedRooms.has(room.fields.id)) { session.activeRoomId = room.fields.id; changed.add(session); return; }
    checkCoordinator(room);
    requireValue(room.members.size < room.fields.capacity, "ROOM_FULL", "A sala está cheia.");
    if(directMode&&room.knownMembers?.size>=32)requireValue(room.knownMembers.has(succession.hash(roomProof(session,room.fields.id))),'ROOM_FULL','A sala atingiu o limite de participantes autorizados.');
    room.members.add(session);
    room.emptySince = null;
    session.activeRoomId = room.fields.id;
    session.joinedRooms.add(room.fields.id);
    session.knownRooms.add(room.fields.id);
    if(directMode){
      room.knownMembers??=new Map();const proof=roomProof(session,room.fields.id),tokenHash=session.tokenHash??succession.hash(proof);
      room.knownMembers.set(tokenHash,{identity:{...session.identity},connectionId:session.connectionId,media:{},tokenHash,publicKey:authority.memberPublic(proof)});
      if(session.grant&&!session.grant.membershipProof){session.grant={...session.grant,membershipProof:proof,expiresAt:Number.MAX_SAFE_INTEGER};clearTimeout(session.socket?.admissionExpiry);}
    }
    markViewers(room, changed);
  }

  function removeRoom(room, changed) {
    grants.delete(room.fields.id);
    for (const session of sessions.values()) {
      if (session.grant?.roomId === room.fields.id) {const socket=session.socket;setImmediate(()=>socket?.close(1008, "Sala encerrada"));}
    }
    markViewers(room, changed);
    for (const member of room.members) {
      if (member.ghost) room.members.delete(member);
      else leave(member, changed, room.fields.id);
    }
    for (const session of sessions.values()) {
      session.knownRooms.delete(room.fields.id);
      session.lastRoomIds.delete(room.fields.id);
    }
    roomsByCode.delete(room.fields.code);
    rooms.delete(room.fields.id);
  }

  function newRoomCode() {
    for (let attempt = 0; attempt < 24; attempt++) {
      const code = Array.from({ length: 8 }, () => roomAlphabet[randomInt(roomAlphabet.length)]).join("");
      if (!roomsByCode.has(code)) return code;
    }
    throw new PilotError("CODE_UNAVAILABLE", "Não foi possível gerar um código único. Tente novamente.");
  }

  function invitedRoom(session, value) {
    requireValue(session.inviteLimit(), "RATE_LIMITED", "Aguarde alguns segundos e tente o código novamente.");
    const code = roomCode(value);
    requireValue(!session.grant || session.grant.code === code, "NOT_ALLOWED", "Este convite pertence a outra sala.");
    requireValue(limitInvitations(), "RATE_LIMITED", "Aguarde alguns segundos e tente o código novamente.");
    const room = roomsByCode.get(code);
    requireValue(room, "NOT_FOUND", "Não encontramos uma sala com esse código.");
    checkMoved(room);
    return room;
  }

  function ownedRoom(session, id, action) {
    const room = rooms.get(id);
    requireValue(room && session.knownRooms.has(id), "NOT_FOUND", "Esta sala não está mais disponível.");
    requireValue(room.fields.ownerId === session.identity.id, "NOT_ALLOWED", `Somente quem criou a sala pode ${action}.`);
    checkMoved(room);
    return room;
  }

  function assertUniqueName(session, name, except) {
    const duplicate = [...session.knownRooms].some((id) => {
      const room = rooms.get(id);
      return room && id !== except && room.fields.ownerId === session.identity.id
        && room.fields.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR");
    });
    requireValue(!duplicate, "DUPLICATE_NAME", "Já existe uma sala com esse nome.");
  }

  function detach(session, changed) {
    const remembered = new Set(session.joinedRooms);
    session.lastFocusedRoomId = session.activeRoomId;
    for (const id of [...session.joinedRooms]) leave(session, changed, id);
    session.lastRoomIds = remembered;
    session.socket = null;
    session.expiresAt = Date.now() + retention;
  }

  function authenticate(socket, data, changed) {
    const grant = socket.directGrant;
    const expectedKey = grant ? digest(grant.token) : keyHash;
    requireValue((!grant || validGrant(grant)) && validText(data.key, 256) && timingSafeEqual(expectedKey, digest(data.key)), "UNAUTHORIZED", "A chave de acesso do piloto é inválida.");
    const name = identityName(data.name);
    if (data.avatarUrl !== undefined) avatarData(data.avatarUrl);
    const token = validText(data.resumeToken, 64) ? data.resumeToken : undefined;
    if(grant?.membershipProof)requireValue(data.handover===true&&token===grant.membershipProof,'UNAUTHORIZED','Retome sua identidade autorizada nesta sala.');
    let session = sessions.get(token);
    const transferred = grant && succession.token(token) && (replica?.claims.get(succession.hash(token))??rooms.get(grant.roomId)?.knownMembers?.get(succession.hash(token)));
    if (data.handover === true) requireValue(grant && (transferred || session?.grant === grant), "UNAUTHORIZED", "Esta sessão não foi transferida para esta sala.");
    const persisted = token && savedIdentities.get(digest(token).toString("hex"));
    requireValue((!session || session.grant?.token === grant?.token) && !(grant && persisted), "UNAUTHORIZED", "Esta sessão pertence a outra conexão.");
    if (session && !session.socket && session.expiresAt <= Date.now()) {
      sessions.delete(token);
      session = undefined;
    }
    if (session) {
      const previous = session.socket;
      if (previous) {
        detach(session, changed);
        previous.close(4001, "Sessão retomada");
        if (data.rejoin === true && changed.size) {
          revision++;
          broadcast(changed);
          changed.clear();
        }
      }
      Object.assign(session.identity, name);
    } else {
      requireValue(sessions.size < maxSessions, "PILOT_FULL", "O piloto está ocupado. Tente novamente mais tarde.");
      const saved = persisted;
      session = {
        grant,
        roomProof:transferred ? token : undefined,
        token: saved || transferred ? token : randomBytes(32).toString("base64url"),
        identity: transferred ? {...transferred.identity, ...name} : { id: saved?.id ?? randomUUID(), ...name, color: "gold" },
        knownRooms: new Set(transferred ? [grant.roomId] : saved?.knownRooms),
        inviteLimit: rateLimit(8, 0.5),
        activeRoomId: null,
        joinedRooms: new Set(),
        lastRoomIds: new Set(),
        media: new Map(),
      };
      sessions.set(session.token, session);
    }
    session.socket = socket;
    session.sentAvatars = new Set();
    const transferredRoom = transferred && rooms.get(grant.roomId);
    const ghost = transferredRoom && [...transferredRoom.members].find(m => m.ghost && m.identity.id === session.identity.id);
    session.connectionId = ghost && data.handover === true ? ghost.connectionId : randomUUID();
    if (ghost) {
      transferredRoom.members.delete(ghost);
      join(session, transferredRoom, changed);
      if (data.handover === true) session.media.set(grant.roomId, {...ghost.media.get(grant.roomId)});
    }
    session.expiresAt = null;
    if (data.avatarUrl !== undefined) setAvatar(session, data.avatarUrl);
    const previousRooms = data.rejoin === true ? [...session.lastRoomIds] : [];
    session.lastRoomIds.clear();
    for (const id of previousRooms) {
      const room = rooms.get(id);
      if (room && !room.delegated && room.members.size < room.fields.capacity) join(session, room, changed);
    }
    if (session.joinedRooms.has(session.lastFocusedRoomId)) session.activeRoomId = session.lastFocusedRoomId;
    changed.add(session);
    return session;
  }

  function setAvatar(session, value) {
    const avatar = avatarData(value);
    if (avatar === null) delete session.identity.avatarId;
    else { const id = digest(avatar).toString("hex"); avatars.set(id, avatar); session.identity.avatarId = id; }
    collectAvatars();
  }

  function applyRequest(session, op, data, changed, invited) {
    if (session.grant && ["invite", "create", "update", "remove"].includes(op)) {
      const room = rooms.get(session.grant.roomId);
      const isOwner = room?.fields.ownerId === session.identity.id;
      const scoped = op === "invite" ? data.roomId : data.id;
      requireValue(room && scoped === session.grant.roomId && op !== "create" &&
        (isOwner || (op === "invite" && session.identity.id === room.coordinatorId)), "NOT_ALLOWED", "Somente quem criou a sala pode fazer isso.");
    }
    switch (op) {
      case "invite": {
        requireValue(directMode, "UNKNOWN_OPERATION", "Convites diretos indisponíveis.");
        if (replica && session.grant) return issueGrant(data.roomId,rooms.get(data.roomId).fields.code);
        const { id: roomId, code } = ownedRoom(session, data.roomId, "convidar").fields;
        return issueGrant(roomId, code);
      }
      case "successionReady": {
        const room = rooms.get(data.roomId);
        requireValue(directMode && room?.members.has(session) && session.identity.id !== (room.coordinatorId ?? room.fields.ownerId), "NOT_ALLOWED", "Entre nesta sala primeiro.");
        const current = roomCheckpoint(room);
        requireValue(!room.delegated && current && current.stateId === data.stateId && succession.validCandidate(data.invitation,current.grant),
          "INVALID_SUCCESSION", "A preparação desta sala foi atualizada.");
        room.ready ??= new Map();
        if (room.ready.get(session.identity.id) !== data.invitation) {
          room.ready.set(session.identity.id,data.invitation);
          markViewers(room,changed);
        }
        return null;
      }
      case "list":
        return list(session);
      case "create": {
        const input = roomInput(data);
        assertUniqueName(session, input.name);
        requireValue(rooms.size < maxRooms, "PILOT_FULL", "O piloto atingiu o limite de salas.");
        const now = Date.now();
        const fields = { ...storeRoomVisual(input), id: randomUUID(), code: newRoomCode(), ownerId: session.identity.id, createdAt: now, updatedAt: now };
        const room = { fields, members: new Set(), emptySince: now };
        if(directMode&&signOwner)room.authority=signOwner({action:'room',room:fields},true);
        persistRoom(session, fields);
        rooms.set(fields.id, room);
        roomsByCode.set(fields.code, room);
        // Old clients retain their protocol behavior; current clients explicitly
        // create metadata without presence, focus changes or media membership.
        if(data.join === false){session.knownRooms.add(fields.id);changed.add(session);}
        else join(session, room, changed);
        if(directMode)issueGrant(fields.id,fields.code);
        return roomRecord(room);
      }
      case "lookup":
      case "join": {
        const room = invited ?? invitedRoom(session, data.code);
        if (!session.knownRooms.has(room.fields.id)) {
          if (op === "join") requireValue(room.members.size < room.fields.capacity, "ROOM_FULL", "A sala está cheia.");
          persistRoom(session, room.fields);
        }
        if (op === "join") join(session, room, changed);
        else if (!session.knownRooms.has(room.fields.id)) {
          session.knownRooms.add(room.fields.id);
          changed.add(session);
        }
        return roomRecord(room);
      }
      case "leave": {
        requireValue(data.roomId === undefined || session.joinedRooms.has(data.roomId), "NOT_ALLOWED", "Entre nesta sala primeiro.");
        const roomId = data.roomId ?? session.activeRoomId;
        if(!persistentHost)delegateIfReady(session,roomId);
        leave(session, changed, roomId);
        return null;
      }
      case "focus":
        requireValue(session.joinedRooms.has(data.roomId), "NOT_ALLOWED", "Entre nesta sala primeiro.");
        session.activeRoomId = data.roomId;
        changed.add(session);
        return null;
      case "update": {
        const room = ownedRoom(session, data.id, "alterá-la");
        const input = roomInput({ ...data.input, capacity: data.input?.capacity ?? room.fields.capacity });
        assertUniqueName(session, input.name, room.fields.id);
        requireValue(input.capacity >= room.members.size, "INVALID_CAPACITY", "A capacidade deve comportar quem já entrou.");
        const signed=data.ownerAuthority;
        const fields = { ...room.fields, ...storeRoomVisual(input, room.fields.visual), updatedAt: signed?.room?.updatedAt??Math.max(Date.now(),room.fields.updatedAt+1) };
        let nextAuthority=room.authority;
        if(room.authority){
          const next=!session.grant&&signOwner?signOwner({action:'room',room:fields}):signed;
          requireValue(next?.action==='room'&&fields.updatedAt>room.fields.updatedAt&&fields.updatedAt<=Date.now()+60_000&&authority.valid(next,room.authority.publicKey)&&authority.canonical(next.room)===authority.canonical(fields),'NOT_ALLOWED','A alteração precisa da assinatura de quem criou a sala.');
          nextAuthority=next;
        }
        persistRoom(session, fields);
        room.authority=nextAuthority;
        room.fields = fields;
        markViewers(room, changed);
        return roomRecord(room);
      }
      case "remove": {
        const room = ownedRoom(session, data.id, "excluí-la");
        if(directMode){
          if(room.authority){
            const record=!session.grant&&signOwner?signOwner({action:'delete',roomId:room.fields.id,ownerId:room.fields.ownerId,createdAt:room.fields.createdAt,deletedAt:Date.now()}):data.ownerAuthority;
            requireValue(record?.action==='delete'&&record.roomId===room.fields.id&&record.ownerId===room.fields.ownerId&&record.createdAt===room.fields.createdAt&&authority.valid(record,room.authority.publicKey),'NOT_ALLOWED','A exclusão precisa da assinatura de quem criou a sala.');
            onDeleted?.(record);
            for(const peer of sessions.values())if(peer.knownRooms.has(room.fields.id))send(peer.socket,{event:'roomDeleted',data:record});
          }
        }
        persistRoom(session, room.fields, true);
        removeRoom(room, changed);
        return null;
      }
      case "roomAsset": {
        const room = rooms.get(data.roomId), id = data.assetId;
        requireValue(room && session.knownRooms.has(data.roomId) && typeof id === "string" && [room.fields.visual?.imageId,room.fields.visual?.bannerId].includes(id) && roomAssets.has(id), "NOT_ALLOWED", "Esta imagem não está disponível nesta sala.");
        return roomAssets.get(id);
      }
      case "name": {
        Object.assign(session.identity, identityName(data.name));
        for (const id of session.joinedRooms) markViewers(rooms.get(id), changed);
        changed.add(session);
        return session.identity;
      }
      case "avatar": {
        setAvatar(session, data.avatarUrl);
        for (const id of session.joinedRooms) markViewers(rooms.get(id), changed);
        changed.add(session);
        return session.identity;
      }
      case "avatarAsset": {
        const id = data.avatarId;
        requireValue(typeof id === "string" && avatars.has(id) && (session.identity.avatarId === id || list(session).some(room => room.members.some(member => member.avatarId === id))), "NOT_ALLOWED", "Esta foto não está disponível nesta sala.");
        send(session.socket, { event: "avatar", data: { id, avatarUrl: avatars.get(id) } });
        session.sentAvatars.add(id);
        return null;
      }
      case "sharing": {
        const room = rooms.get(data.roomId ?? session.activeRoomId);
        requireValue(room && room.members.has(session), "NOT_ALLOWED", "Entre em uma sala para compartilhar.");
        const camera = data.kind === "camera";
        requireValue(data.kind === undefined || data.kind === "screen" || camera, "INVALID_SHARING", "O tipo do compartilhamento é inválido.");
        requireValue(typeof data.sharing === "boolean", "INVALID_SHARING", "O estado do compartilhamento é inválido.");
        if (data.sharing) {
          const { sourceName, streamId } = data;
          requireValue(typeof streamId === "string" && streamId.trim() && validText(streamId, 128)
            && (sourceName == null || validText(sourceName, 160)), "INVALID_SHARING", "Os dados do compartilhamento são inválidos.");
          const previous = session.media.get(room.fields.id) ?? {};
          session.media.set(room.fields.id, camera ? { ...previous, cameraSharing: true, cameraStreamId: streamId } : { ...previous, sharing: true, sourceName: sourceName || undefined, streamId });
        } else {
          const previous = { ...session.media.get(room.fields.id) };
          if (camera) { previous.cameraSharing = false; delete previous.cameraStreamId; }
          else { previous.sharing = false; delete previous.sourceName; delete previous.streamId; }
          session.media.set(room.fields.id, previous);
        }
        markViewers(room, changed);
        return null;
      }
      case "ping":
        return null;
      default:
        throw new PilotError("UNKNOWN_OPERATION", "A operação solicitada é desconhecida.");
    }
  }

  function prepareSignal(session, { roomId, target, kind, payload }) {
    roomId ??= session.activeRoomId;
    const room = rooms.get(roomId);
    requireValue(room && room.members.has(session), "NOT_ALLOWED", "O sinal deve pertencer a uma sala em que você entrou.");
    const peer = [...room.members].find((member) => member !== session
      && member.identity.id === target && member.socket?.readyState === WebSocket.OPEN);
    requireValue(peer, "NOT_ALLOWED", "O participante precisa estar na mesma sala.");
    const data = { roomId, from: session.identity.id, connectionId: session.connectionId, kind, payload: signalPayload(kind, payload) };
    return () => send(peer.socket, { event: "signal", data });
  }

  function issueGrant(roomId, code) {
    let grant = grants.get(roomId);
    if (!grant || grant.expiresAt <= Date.now()) {
      grant = {roomId, code, token: randomBytes(32).toString("base64url"), expiresAt: Date.now() + 86_400_000};
      grants.set(roomId, grant);
      rooms.get(roomId)?.ready?.clear();
    }
    return grant;
  }

  if (replica) {
    const {state,peerId,assets,avatarAssets} = replica;
    const {ownerId,id,code,createdAt,updatedAt} = state.room;
    const fields = {...roomInput(state.room),ownerId,id,code,createdAt,updatedAt};
    const room = {fields,members:new Set(),emptySince:null,ownerTokenHash:state.ownerTokenHash,coordinatorId:peerId,term:state.term + 1,authority:state.authority,knownMembers:new Map(state.members.map(m=>[m.tokenHash,m])),admissions:new Map(state.members.filter(m=>m.admission).map(m=>[m.tokenHash,m.admission]))};
    rooms.set(id,room);
    roomsByCode.set(code,room);
    grants.set(id,state.grant);
    replica.claims = new Map([[state.ownerTokenHash,{identity:{id:ownerId,color:"gold"}}]]);
    for (const member of state.members) {
      const candidate = member.identity;
      const identity = {id:candidate.id,...identityName(candidate.name),color:"gold"};
      if (typeof candidate.avatarId === "string" && /^[a-f0-9]{64}$/.test(candidate.avatarId)) identity.avatarId = candidate.avatarId;
      replica.claims.set(member.tokenHash,{identity});
      if (replica.durable || identity.id === state.coordinatorId) continue;
      const media = {};
      for (const key of ["sharing","cameraSharing"]) if (typeof member.media[key] === "boolean") media[key] = member.media[key];
      for (const key of ["streamId","cameraStreamId","sourceName"]) if (validText(member.media[key],key === "sourceName" ? 160 : 128)) media[key] = member.media[key];
      room.members.add({identity,connectionId:member.connectionId,tokenHash:member.tokenHash,publicKey:member.publicKey,media:new Map([[id,media]]),ghost:true});
    }
    for (const [assetId,data] of Object.entries(assets)) roomAssets.set(assetId,data);
    for (const [assetId,data] of Object.entries(avatarAssets)) avatars.set(assetId,data);
    ghostTimer = setTimeout(() => {
      const changed = new Set();
      for (const member of room.members) if (member.ghost) { room.members.delete(member); markViewers(room,changed); }
      if (!room.members.size) room.emptySince = Date.now();
      if (changed.size) { revision++; broadcast(changed); }
    },15_000);
    ghostTimer.unref();
  }

  wss.on("connection", (socket) => {
    let session;
    let malformed = 0;
    const limitRequest = rateLimit(256, 48);
    const deadline = setTimeout(() => socket.terminate(), authTimeout);
    const expiry = socket.directGrant && !socket.directGrant.membershipProof && setTimeout(() => socket.terminate(), Math.max(1, socket.directGrant.expiresAt - Date.now()));
    socket.admissionExpiry=expiry;
    deadline.unref();
    socket.alive = true;
    socket.on("pong", () => { socket.alive = true; });
    // ws handles the close handshake after protocol errors, including oversized frames.
    socket.on("error", () => {});
    socket.on("close", () => {
      clearTimeout(expiry);
      clearTimeout(deadline);
      if (session?.socket !== socket) return;
      const changed = new Set();
      if(!persistentHost)for (const id of session.joinedRooms) delegateIfReady(session,id);
      detach(session, changed);
      if (changed.size) {
        revision++;
        broadcast(changed);
      }
    });
    async function reconcileMembership(room) {
      try { await beforeMembership(room.fields.id); }
      catch { throw new PilotError("NOT_FOUND", "Esta sala não está mais disponível."); }
    }
    function checkMembership(room, grant) {
      requireValue(!closing && socket.readyState === WebSocket.OPEN && rooms.get(room.fields.id) === room,
        "NOT_FOUND", "Esta sala não está mais disponível.");
      requireValue(!grant || validGrant(grant), "UNAUTHORIZED", "Convite encerrado.");
      checkMoved(room);
      checkCoordinator(room);
    }
    async function receive(raw, isBinary) {
      if ((session && session.socket !== socket) || socket.readyState !== WebSocket.OPEN) return;
      let id = null;
      let op;
      try {
        requireValue(limitRequest(), "RATE_LIMITED", "Muitas mensagens em pouco tempo.");
        let request;
        if (!isBinary) {
          try { request = JSON.parse(raw.toString()); } catch { /* Reply without reflecting invalid input. */ }
        }
        if (typeof request?.id === "string" && /^[a-zA-Z0-9._:-]{1,64}$/.test(request.id)) id = request.id;
        requireValue(id && typeof request.op === "string" && request.op.length <= 24 && record(request.data), "INVALID_REQUEST", "A mensagem do piloto é inválida.");
        op = request.op;
        const { data } = request;
        const changed = new Set();
        let result = null;
        let forward;
        if (op === "hello") {
          requireValue(!session, "INVALID_REQUEST", "Esta conexão já foi autenticada.");
          const grant = socket.directGrant;
          if (beforeMembership && grant && succession.token(data.resumeToken) && validGrant(grant) &&
              validText(data.key, 256) && timingSafeEqual(digest(grant.token), digest(data.key))) {
            const prior = sessions.get(data.resumeToken);
            const priorSocket = prior?.socket;
            const room = rooms.get(grant.roomId);
            const tokenHash = succession.hash(data.resumeToken);
            const claim = replica?.claims.get(tokenHash) ?? room?.knownMembers?.get(tokenHash);
            const restoresGhost = claim && [...(room?.members ?? [])].some(member => member.ghost &&
              (member.identity.id === claim.identity.id || member.identity.id === prior?.identity.id));
            const rejoinedRooms = priorSocket ? prior.joinedRooms : prior?.lastRoomIds;
            if (room && (restoresGhost || (data.rejoin === true && rejoinedRooms?.has(grant.roomId)))) {
              await reconcileMembership(room);
              checkMembership(room, grant);
              requireValue(sessions.get(data.resumeToken) === prior && prior?.socket === priorSocket,
                "UNAUTHORIZED", "Esta sessão foi retomada em outra conexão.");
            }
          }
          session = authenticate(socket, data, changed);
          clearTimeout(deadline);
          revision++;
          result = { identity: session.identity, resumeToken: session.token, iceServers: configuredIce, capabilities: {roomVisuals: true}, ...snapshot(session) };
        } else {
          requireValue(session, "UNAUTHORIZED", "Conecte-se com a chave de acesso do piloto.");
          requireValue(!session.grant || validGrant(session.grant), "UNAUTHORIZED", "Convite encerrado.");
          let invited;
          if (beforeMembership && op === "join") {
            invited = invitedRoom(session, data.code);
            if (!session.joinedRooms.has(invited.fields.id)) {
              const grant = session.grant;
              await reconcileMembership(invited);
              checkMembership(invited, grant);
              requireValue(session.socket === socket && sessions.get(session.token) === session && session.grant === grant,
                "UNAUTHORIZED", "Esta sessão foi retomada em outra conexão.");
            }
          }
          if (op === "signal") forward = prepareSignal(session, data);
          else result = applyRequest(session, op, data, changed, invited);
          if (changed.size) revision++;
        }
        sendAvatars(session);
        send(socket, { id, ok: true, result });
        broadcast(changed);
        if (forward) forward();
      } catch (error) {
        const referencedAssets = new Set([...rooms.values()].flatMap(room => [room.fields.visual?.imageId,room.fields.visual?.bannerId]));
        for(const asset of roomAssets.keys()) if(!referencedAssets.has(asset)) roomAssets.delete(asset);
        const pilotError = error instanceof PilotError ? error : new PilotError("INTERNAL_ERROR", "Não foi possível concluir a operação.");
        send(socket, { id, ok: false, error: { code: pilotError.code, message: pilotError.message, redirectInvitation:pilotError.redirectInvitation } });
        if (pilotError.code === "INVALID_REQUEST" && ++malformed >= 4) socket.close(1008, "Mensagens inválidas");
        if (pilotError.code === "RATE_LIMITED" && id === null) socket.close(1008, "Limite de mensagens");
        if (pilotError.code === "UNAUTHORIZED" && op === "hello") socket.close(1008, "Acesso recusado");
      }
    }
    let tail = Promise.resolve(), pendingFrames = 0, pendingBytes = 0;
    socket.on("message", (raw, isBinary) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      if (pendingFrames >= 256 || pendingBytes + raw.length > maxBufferedBytes) {
        socket.close(1008, "Limite de mensagens");
        return;
      }
      pendingFrames++;
      pendingBytes += raw.length;
      tail = tail.then(() => receive(raw, isBinary)).catch(() => socket.terminate()).finally(() => {
        pendingFrames--;
        pendingBytes -= raw.length;
      });
    });
  });

  let heartbeat;
  function sweep() {
    for (const socket of wss.clients) {
      if (!socket.alive) socket.terminate();
      else if (socket.readyState === WebSocket.OPEN) {
        socket.alive = false;
        socket.ping();
      }
    }
    const now = Date.now();
    for (const [token, session] of sessions) {
      if (!session.socket && session.expiresAt <= now) sessions.delete(token);
    }
    collectAvatars();
    const changed = new Set();
    for (const room of rooms.values()) {
      if (!persistentHost && !storagePath && !replica?.durable && room.emptySince !== null && now - room.emptySince >= retention) removeRoom(room, changed);
    }
    if (changed.size) {
      revision++;
      broadcast(changed);
    }
  }

  let started;
  let closing;
  if (replica) {
    heartbeat = setInterval(sweep,heartbeatInterval);
    heartbeat.unref();
  }
  return {
    importOwnedLegacy(saved,proofs){
      if(rooms.size||sessions.size||!storagePath)return;
      requireValue(saved?.version===1&&Array.isArray(saved.rooms)&&Array.isArray(saved.identities)&&record(saved.assets),'INVALID_REQUEST','Arquivo legado inválido.');
      const matches=proofs.filter(succession.token).map(proof=>({proof,identity:saved.identities.find(value=>value.tokenHash===succession.hash(proof))})).filter(value=>value.identity);
      matches.sort((a,b)=>saved.rooms.filter(room=>room.ownerId===b.identity.id).length-saved.rooms.filter(room=>room.ownerId===a.identity.id).length);
      const chosen=matches[0];if(!chosen)return;
      const fields=saved.rooms.filter(room=>room.ownerId===chosen.identity.id);if(!fields.length)return;
      requireValue(fields.length<=32,'INVALID_REQUEST','Há salas demais para migrar.');
      const assets={};for(const room of fields){roomInput(room);roomCode(room.code);requireValue(typeof room.id==='string'&&Number.isSafeInteger(room.createdAt)&&Number.isSafeInteger(room.updatedAt),'INVALID_REQUEST','Sala legada inválida.');
        for(const key of ['image','banner']){const id=room.visual?.[key+'Id'];if(id){roomVisual({[key]:saved.assets[id]});requireValue(succession.hash(saved.assets[id])===id,'INVALID_VISUAL','Imagem inválida.');assets[id]=saved.assets[id];}}
      }
      const identity={id:chosen.identity.id,knownRooms:fields.map(room=>room.id)};
      const snapshot={version:1,rooms:fields,assets,identities:[{tokenHash:succession.hash(chosen.proof),...identity}]};
      const {atomic}=require('./peer-store.cjs');atomic(storagePath,snapshot);
      savedIdentities=new Map([[succession.hash(chosen.proof),identity]]);for(const fields of snapshot.rooms){const room={fields,members:new Set(),emptySince:null};rooms.set(fields.id,room);roomsByCode.set(fields.code,room);}for(const [id,data] of Object.entries(assets))roomAssets.set(id,data);
      return {resumeToken:chosen.proof,roomCount:fields.length};
    },
    hasRoom:id=>rooms.has(id),
    adoptAdmissions(state){
      const room=rooms.get(state.roomId);if(!room)return;
      room.knownMembers??=new Map();room.admissions??=new Map();
      for(const m of state.members)if(m.admission){
        if(!room.knownMembers.has(m.tokenHash))room.knownMembers.set(m.tokenHash,m);
        room.admissions.set(m.tokenHash,m.admission);
      }
    },
    activeMembers:id=>[...(rooms.get(id)?.members??[])].filter(member=>member.socket?.readyState===WebSocket.OPEN).length,
    isServing:id=>{const room=rooms.get(id);return !!room&&!room.delegated&&(persistentHost||room.members.size>0);},
    adoptRoomState(state,images){const room=rooms.get(state.roomId);if(!room||!room.authority||state.room.updatedAt<=room.fields.updatedAt)return;
      requireValue(authority.valid(state.authority,room.authority.publicKey)&&authority.canonical(state.authority.room)===authority.canonical(state.room),'NOT_ALLOWED','Alteração não autorizada.');
      room.fields=state.room;room.authority=state.authority;for(const [id,data] of Object.entries(images.assets))roomAssets.set(id,data);
      const changed=new Set();markViewers(room,changed);revision++;broadcast(changed);
    },
    restoreRoomState(state,supplied){const room=rooms.get(state.roomId);if(room&&room.fields.ownerId===state.room.ownerId&&room.fields.code===state.room.code){
      const images=replicaAssets(state,supplied?.assets,supplied?.avatars);
      for(const [id,data]of Object.entries(images.assets))roomAssets.set(id,data);
      for(const [id,data]of Object.entries(images.avatars))avatars.set(id,data);
      room.fields=state.room;room.authority=state.authority;room.term=state.term+1;room.knownMembers=new Map(state.members.map(m=>[m.tokenHash,m]));grants.set(state.roomId,state.grant);
    }},
    forgetRoom(id){const room=rooms.get(id);if(!room)return;persistRoom({token:'',knownRooms:[]},room.fields,true);const changed=new Set();removeRoom(room,changed);revision++;broadcast(changed);},
    replicaAssets,
    validGrant,
    // Internal native rendezvous: never exposed as an owner API or global key.
    roomGrant(roomId,code){const room=rooms.get(roomId);if(!directMode||!room||room.delegated||room.fields.code!==code)return;return issueGrant(roomId,code);},
    allowsReplica(state, self) {
      const local = rooms.get(state.roomId);
      if (!local) return true;
      const owner = [...sessions.values()].find(session => !session.grant && session.identity.id === local.fields.ownerId);
      const ownerHash = owner && succession.hash(roomProof(owner,state.roomId));
      return (!!local.delegated || local.members.size === 0) && self.identity.id === local.fields.ownerId && self.tokenHash === ownerHash
        && local.fields.code === state.room.code && local.fields.createdAt === state.room.createdAt
        && state.room.ownerId === local.fields.ownerId && state.ownerTokenHash === ownerHash;
    },
    upgradeGuest(request, socket, head, credentials) {
      const grant = directMode && validGrant(credentials);
      if (!grant) { socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"); return; }
      upgrade(request, socket, head, grant);
    },
    start() {
      if (closing) return Promise.reject(new Error("O piloto foi encerrado."));
      started ??= new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          server.off("error", reject);
          heartbeat = setInterval(sweep, heartbeatInterval);
          heartbeat.unref();
          const bound = server.address();
          const urlHost = host.includes(":") ? `[${host}]` : host;
          resolve({ url: `http://${urlHost}:${bound.port}`, port: bound.port });
        });
      });
      return started;
    },
    close() {
      closing ??= (async () => {
        await started?.catch(() => {});
        clearTimeout(ghostTimer);
        clearInterval(heartbeat);
        for (const socket of wss.clients) socket.terminate();
        const closed = new Promise((resolve) => wss.close(resolve));
        if (server.listening) {
          const stopped = new Promise((resolve) => server.close(resolve));
          server.closeAllConnections();
          await stopped;
        }
        await closed;
      })();
      return closing;
    },
  };
}

module.exports = { createPilotServer, normalizeIceServers, roomInput };
