"use strict";

const {createHash} = require("node:crypto");
const {decodeInvite} = require("./direct-invite.cjs");

const hash = value => createHash("sha256").update(value).digest("hex");
const uuid = value => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const sha = value => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
const token = value => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
const sameGrant = (a, b) => !!a && !!b && ["roomId","code","expiresAt","token"].every(key => a[key] === b[key]);
function check(value) {
  if (!value) throw new Error("O checkpoint da sala é inválido ou está desatualizado.");
}
function stateId({v,roomId,term,coordinatorId,ownerTokenHash,room,grant,members,authority}) {
  const core = {v,roomId,term,coordinatorId,ownerTokenHash,room,grant,members,...(authority?{authority}:{})};
  // Renderer validation and IPC can reconstruct objects in a different key order.
  return hash(JSON.stringify(core, (_key, value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key,value[key]]));
  }));
}
function validCandidate(invitation, grant, durable=false) {
  try { return sameGrant(decodeInvite(invitation,{allowExpired:durable}), grant); } catch { return false; }
}
function checkState(state, proof, {durable=false}={}) {
  check(state?.v === 1 && uuid(state.roomId) && uuid(state.coordinatorId) && sha(state.ownerTokenHash)
    && Number.isSafeInteger(state.term) && state.term >= 1 && state.term < Number.MAX_SAFE_INTEGER
    && Number.isSafeInteger(state.revision) && state.revision >= 0 && token(proof));
  const {room,grant,members,candidates} = state;
  check(room?.id === state.roomId && uuid(room.ownerId) && room.members === undefined
    && grant?.roomId === state.roomId && grant.code === room.code && typeof room.code === "string"
    && /^[A-HJ-NP-Z2-9]{8}$/.test(room.code) && token(grant.token)
    && Number.isSafeInteger(grant.expiresAt) && (durable || grant.expiresAt > Date.now())
    && grant.expiresAt <= Date.now() + 86400000 + 300000
    && Array.isArray(members) && members.length > 0 && members.length <= 32
    && Array.isArray(candidates) && candidates.length <= members.length);
  check(Buffer.byteLength(JSON.stringify(state)) <= 127 * 1024 && state.stateId === stateId(state));
  const hashes = new Set(), ids = new Set();
  for (const m of members) {
    check(uuid(m?.identity?.id) && uuid(m.connectionId) && sha(m.tokenHash)
      && !ids.has(m.identity.id) && !hashes.has(m.tokenHash) && m.media && typeof m.media === "object"
      && (m.identity.id === room.ownerId ? m.tokenHash === state.ownerTokenHash : m.tokenHash !== state.ownerTokenHash));
    hashes.add(m.tokenHash);
    ids.add(m.identity.id);
  }
  check(ids.has(state.coordinatorId));
  for (const c of candidates) check(ids.has(c?.peerId) && c.peerId !== state.coordinatorId && validCandidate(c.invitation,grant,durable));
  const self = members.find(m => m.tokenHash === hash(proof));
  check(self && (durable || self.identity.id !== state.coordinatorId));
  return self;
}

module.exports = {hash, token, stateId, sameGrant, checkState, validCandidate, check};
