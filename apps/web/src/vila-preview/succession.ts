import {normalizeRoomCode,readRoomVisualData,validateRoomInput,type Person,type RoomRecord} from './rooms';
type Admission={action:'admit';roomId:string;memberId:string;memberKey:string;tokenHash:string;publicKey:string;signature:string};
export type SuccessionMember={identity:Person&{id:string};connectionId:string;media:{sharing?:boolean;sourceName?:string;streamId?:string;cameraSharing?:boolean;cameraStreamId?:string};tokenHash:string;publicKey?:string;admission?:Admission};
export type SuccessionState={v:1;roomId:string;term:number;revision:number;coordinatorId:string;ownerTokenHash:string;stateId:string;room:RoomRecord;grant:{roomId:string;code:string;token:string;expiresAt:number};members:SuccessionMember[];candidates:{peerId:string;invitation:string}[];successorId?:string;delegated?:true;authority?:{action:'room';room:RoomRecord;publicKey:string;signature:string}};
export type PreparedSuccession={roomId:string;peerId:string;invitation:string;stateId:string};
export type ActivatedSuccession={roomId:string;peerId:string;invitation:string};
export type SuccessionPreparation={state:SuccessionState;proof:string;assets?:Record<string,string>;avatars?:Record<string,string>};
const text=(v:unknown,n:number):v is string=>typeof v==='string'&&v.length>0&&v.length<=n&&!/[\x00-\x1f\x7f]/.test(v);
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function readSuccession(value:unknown):SuccessionState|null{
 try{
  const s=value as SuccessionState;
  if(!s||s.v!==1||!text(s.roomId,64)||!text(s.coordinatorId,64)||!hash(s.stateId)||!hash(s.ownerTokenHash)||!Number.isSafeInteger(s.term)||s.term<0||!Number.isSafeInteger(s.revision)||s.revision<0)return null;
  if(!s.room||s.room.id!==s.roomId||!text(s.room.ownerId,64)||!Number.isFinite(s.room.createdAt)||!Number.isFinite(s.room.updatedAt))return null;
  const fields=validateRoomInput(s.room),code=normalizeRoomCode(s.room.code);
  if(!s.grant||s.grant.roomId!==s.roomId||s.grant.code!==code||!text(s.grant.token,64)||s.grant.token.length<32||!Number.isSafeInteger(s.grant.expiresAt)||s.grant.expiresAt<=Date.now())return null;
  if(!Array.isArray(s.members)||s.members.length>32||!Array.isArray(s.candidates)||s.candidates.length>32)return null;
  const ids=new Set<string>(),proofs=new Set<string>(),members:SuccessionMember[]=[];
  for(const m of s.members){
   const p=m?.identity;
   if(!p||!text(p.id,64)||!text(p.name,40)||!text(p.initials,8)||!text(p.color,40)||!text(m.connectionId,64)||!hash(m.tokenHash)||ids.has(p.id)||proofs.has(m.tokenHash))return null;
   if(p.avatarId!==undefined&&!hash(p.avatarId))return null;
   const media:SuccessionMember['media']={};
   for(const k of ['sharing','cameraSharing'] as const){if(m.media?.[k]!==undefined){if(typeof m.media[k]!=='boolean')return null;media[k]=m.media[k];}}
   for(const k of ['sourceName','streamId','cameraStreamId'] as const){if(m.media?.[k]!==undefined){if(typeof m.media[k]!=='string'||m.media[k]!.length>(k==='sourceName'?160:128))return null;media[k]=m.media[k];}}
   if(m.publicKey!==undefined&&(!text(m.publicKey,80)||m.publicKey.length!==59))return null;
   const cert=m.admission;
   if(cert&&(cert.action!=='admit'||cert.roomId!==s.roomId||cert.memberId!==p.id||cert.memberKey!==m.publicKey||cert.tokenHash!==m.tokenHash||!text(cert.publicKey,59)||!text(cert.signature,86)))return null;
   ids.add(p.id);proofs.add(m.tokenHash);members.push({identity:{id:p.id,name:p.name,initials:p.initials,color:p.color,...(p.avatarId?{avatarId:p.avatarId}:{})},connectionId:m.connectionId,tokenHash:m.tokenHash,media,...(m.publicKey?{publicKey:m.publicKey}:{}),...(cert?{admission:cert}:{})});
  }
  const peers=new Set<string>(),candidates:SuccessionState['candidates']=[];
  for(const c of s.candidates){if(!ids.has(c.peerId)||peers.has(c.peerId)||!text(c.invitation,4096)||!c.invitation.startsWith('OLEAF1.'))return null;peers.add(c.peerId);candidates.push({peerId:c.peerId,invitation:c.invitation});}
  if(s.successorId!==undefined&&!peers.has(s.successorId))return null;
  return {v:1,roomId:s.roomId,coordinatorId:s.coordinatorId,term:s.term,revision:s.revision,ownerTokenHash:s.ownerTokenHash,stateId:s.stateId,
   room:{...fields,id:s.roomId,code,ownerId:s.room.ownerId,createdAt:s.room.createdAt,updatedAt:s.room.updatedAt,...(s.room.visual?{visual:readRoomVisualData(s.room.visual)}:{})},
   grant:{roomId:s.roomId,code,token:s.grant.token,expiresAt:s.grant.expiresAt},members,candidates,...(s.successorId?{successorId:s.successorId}:{}),...(s.delegated===true?{delegated:true}:{} ),...(s.authority?{authority:s.authority}:{})};
 }catch{return null;}
}
export function successor(state:SuccessionState){return state.successorId?state.candidates.find(c=>c.peerId===state.successorId):undefined;}
