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
module.exports={canonical,seal,valid,validRendezvous,createKey,memberKey,memberPublic};
