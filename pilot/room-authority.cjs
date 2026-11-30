"use strict";
const {createHash,generateKeyPairSync,createPrivateKey,createPublicKey,sign,verify} = require("node:crypto");
function canonical(v) {
  if (Array.isArray(v)) return '['+v.map(canonical).join(',')+']';
  if (v && typeof v === 'object') return '{'+Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
  return JSON.stringify(v);
}
function createKey(){return generateKeyPairSync('ed25519').privateKey.export({format:'pem',type:'pkcs8'});}
function memberKey(proof){const seed=createHash('sha256').update('oleaf-member-transport-v1:'+proof).digest();return createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed]),format:'der',type:'pkcs8'}).export({format:'pem',type:'pkcs8'});}
function memberPublic(proof){return createPublicKey(memberKey(proof)).export({format:'der',type:'spki'}).toString('base64url');}
function seal(value,key) {
  const privateKey=createPrivateKey(key),publicKey=createPublicKey(privateKey).export({format:'der',type:'spki'}).toString('base64url');
  return {...value,publicKey,signature:sign(null,Buffer.from(canonical({...value,publicKey})),privateKey).toString('base64url')};
}
function valid(value,publicKey) {
  try {
    if(!value||value.publicKey!==publicKey||typeof value.signature!=='string'||value.signature.length!==86)return false;
    const {signature,...payload}=value;
    return verify(null,Buffer.from(canonical(payload)),createPublicKey({key:Buffer.from(publicKey,'base64url'),format:'der',type:'spki'}),Buffer.from(signature,'base64url'));
  }catch{return false;}
}
function validRendezvous(value,{nonce,fingerprint,roomId,code},members){
  // The one-use nonce and local six-second handshake deadline establish liveness.
  // Allow ordinary clock differences when checking the peer's signed timestamp.
  return value?.action==='rendezvous' && value.nonce===nonce && value.fingerprint===fingerprint &&
    value.roomId===roomId && value.code===code && Number.isSafeInteger(value.at) && Math.abs(Date.now()-value.at)<=5*60_000 &&
    members.some(member=>member.publicKey && member.publicKey===value.publicKey) && valid(value,value.publicKey);
}
// A checkpoint stores one certificate per member, even after many handovers.
// Send only the path for the identity that needs to prove admission.
function admissionPath(state,key){
  const byKey=new Map(state.members.map(member=>[member.publicKey,member.admission]));
  const path=[],seen=new Set();
  while(key&&key!==state.authority?.publicKey&&path.length<32&&!seen.has(key)){
    const cert=byKey.get(key);
    if(!cert)return [];
    path.unshift(cert);seen.add(key);key=cert.publicKey;
  }
  return key===state.authority?.publicKey?path:[];
}
function verifiedPath(path,root,room,ownerHash){
  if(!root||!Array.isArray(path)||!path.length||path.length>32)return false;
  let issuer=root;
  const ids=new Set(),keys=new Set([root]),hashes=new Set();
  for(const cert of path){
    if(!cert||cert.action!=='admit'||cert.roomId!==room.id||!(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i).test(cert.memberId)
        ||typeof cert.memberKey!=='string'||!(/^[A-Za-z0-9_-]{59}$/).test(cert.memberKey)||!(/^[a-f0-9]{64}$/).test(cert.tokenHash)
        ||ids.has(cert.memberId)||keys.has(cert.memberKey)||hashes.has(cert.tokenHash)
        ||(cert.memberId===room.ownerId&&(issuer!==root||(ownerHash&&cert.tokenHash!==ownerHash)))
        ||(ownerHash&&cert.tokenHash===ownerHash&&cert.memberId!==room.ownerId)||!valid(cert,issuer))return false;
    ids.add(cert.memberId);keys.add(cert.memberKey);hashes.add(cert.tokenHash);issuer=cert.memberKey;
  }
  return true;
}
function validAdmissions(state){
  const members=state.members.filter(member=>member.admission);
  if(!members.length)return true;
  const paths=new Map(),root=state.authority?.publicKey;
  for(const member of members){
    const cert=member.admission;
    if(cert.memberKey!==member.publicKey||cert.memberId!==member.identity.id||cert.tokenHash!==member.tokenHash||
       paths.has(cert.memberKey)||!verifiedPath([cert],cert.publicKey,state.room,state.ownerTokenHash)||
       (cert.memberId===state.room.ownerId&&cert.publicKey!==root))return false;
    paths.set(cert.memberKey,cert.publicKey);
  }
  for(let key of paths.keys()){
    let depth=0;
    while(key&&key!==root&&depth++<32)key=paths.get(key);
    if(!root||key!==root)return false;
  }
  return true;
}
module.exports={canonical,seal,valid,validRendezvous,createKey,memberKey,memberPublic,admissionPath,verifiedPath,validAdmissions};
