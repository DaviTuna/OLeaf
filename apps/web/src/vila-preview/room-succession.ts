import type {PilotClientPort} from './pilot-client';
import type {DirectBridge} from './direct-client';
import type {RoomRecord} from './rooms';
import {successor,type SuccessionState} from './succession';
type Context={client:PilotClientPort;room:RoomRecord;joined:boolean;invitation?:string};
type Grant=SuccessionState['grant'];
type Authority=Grant&{fingerprint:string};
type Authorities={current?:Authority;next?:Authority};
type RecordState={state:SuccessionState;client:PilotClientPort;proof:string;authority:Authorities;generation:number;prepared?:string;artwork?:string;work?:Promise<void>;error?:string;retry?:ReturnType<typeof setTimeout>;failures?:number};
type Bookmark=Authorities&{roomId:string;ownerId:string;code:string;createdAt:number};
type Options={bridge:DirectBridge;context(roomId:string):Context|undefined;needsRecovery(roomId:string):void;storage?:Pick<Storage,'getItem'|'setItem'>};
const bookmarkKey='oleaf.succession.owners.v2';
function validAuthority(value:unknown):value is Authority{
 if(!value||typeof value!=='object')return false;
 const grant=value as Partial<Authority>;
 return typeof grant.roomId==='string'&&grant.roomId.length>0&&grant.roomId.length<=64&&typeof grant.code==='string'&&/^[A-HJ-NP-Z2-9]{8}$/.test(grant.code)
  &&typeof grant.token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(grant.token)&&typeof grant.fingerprint==='string'&&/^[a-f0-9]{64}$/.test(grant.fingerprint)
  &&typeof grant.expiresAt==='number'&&Number.isSafeInteger(grant.expiresAt)&&grant.expiresAt>Date.now();
}
function invitationAuthority(invitation?:string):Authority|undefined{
 try{
  if(!invitation||invitation.length>4096||!invitation.startsWith('OLEAF1.'))return;
  const value=JSON.parse(atob(invitation.slice(7).replace(/-/g,'+').replace(/_/g,'/')));
  if(value?.v!==1||!validAuthority(value))return;
  const {roomId,code,token,expiresAt,fingerprint}=value;
  return {roomId,code,token,expiresAt,fingerprint};
 }catch{return;}
}
function sameGrant(a:Grant,b:Grant){return a.roomId===b.roomId&&a.code===b.code&&a.token===b.token&&a.expiresAt===b.expiresAt;}
function matchesRoom(bookmark:Bookmark,room:RoomRecord){
 return room.id===bookmark.roomId&&room.ownerId===bookmark.ownerId&&room.code===bookmark.code&&room.createdAt===bookmark.createdAt;
}
export class RoomSuccession {
 private records=new Map<string,RecordState>();private closed=false;
 private bookmarks=new Map<string,Bookmark>();
 constructor(private options:Options){
  try{
   const raw=options.storage?.getItem(bookmarkKey);if(raw&&raw.length<=1024*1024){const values:unknown=JSON.parse(raw);
    if(Array.isArray(values))for(const b of values.slice(-32)){
     if(typeof b?.ownerId!=='string'||!b.ownerId.length||b.ownerId.length>64||!Number.isFinite(b.createdAt))continue;
     const usable=(a:unknown)=>validAuthority(a)&&a.roomId===b.roomId&&a.code===b.code?a:undefined;
     const current=usable(b.current),next=usable(b.next);
     if(current||next)this.bookmarks.set(b.roomId,{roomId:b.roomId,code:b.code,ownerId:b.ownerId,createdAt:b.createdAt,current,next});
    }
   }
  }catch{/* Corrupt local bookmarks cannot authorize an endpoint. */}
 }
 observe(client:PilotClientPort,state:SuccessionState){
  if(this.closed)return;
  const context=this.options.context(state.roomId);
  if(!context||context.client!==client)return;
  const previous=this.records.get(state.roomId);
  if(previous&&(state.term<previous.state.term||state.term===previous.state.term&&state.revision<previous.state.revision))return;
  if(previous&&state.term===previous.state.term&&state.coordinatorId!==previous.state.coordinatorId)return;
  const record:RecordState=previous??{state,client,proof:'',authority:{},generation:0};
  if(record.state.stateId!==state.stateId||record.client!==client){clearTimeout(record.retry);record.retry=undefined;record.failures=0;}
  if(record.client!==client){record.generation++;record.prepared=undefined;}
  record.state=state;record.client=client;record.proof=client.getSessionProof?.(state.roomId)??'';
  const serving=invitationAuthority(context.invitation),elected=invitationAuthority(successor(state)?.invitation);
  record.authority={
   current:serving&&serving.roomId===state.roomId&&serving.code===state.room.code?serving:undefined,
   next:elected&&sameGrant(elected,state.grant)?elected:undefined,
  };
  this.records.set(state.roomId,record);
  if(client.identity.id===state.room.ownerId){
   const bookmark={roomId:state.roomId,ownerId:state.room.ownerId,code:state.room.code,createdAt:state.room.createdAt,...record.authority};
   this.bookmarks.delete(state.roomId);
   if((bookmark.current||bookmark.next)&&matchesRoom(bookmark,context.room))this.bookmarks.set(state.roomId,bookmark);
   while(this.bookmarks.size>32)this.bookmarks.delete(this.bookmarks.keys().next().value!);
   this.persistBookmarks();
  }
  if(context.joined&&state.delegated&&successor(state))
   this.options.needsRecovery(state.roomId);
  if(context.joined&&client.identity.id!==state.coordinatorId&&record.proof&&this.options.bridge.prepareSuccession&&
    (record.prepared!==state.stateId||record.artwork!==this.artwork(record).signature)&&!record.work&&!record.retry){
   const source=record.client,stateId=record.state.stateId,work=this.prepare(record);record.work=work;
   void work.finally(()=>{if(record.work===work){record.work=undefined;
    if(!this.closed&&(record.client!==source||record.state.stateId!==stateId))this.observe(record.client,record.state);
   }});
  }
 }
 private artwork(record:RecordState){
  const state=record.state,context=this.options.context(state.roomId),assets:Record<string,string>={},avatars:Record<string,string>={};
  for(const key of ['image','banner'] as const){
   const idKey=key==='image'?'imageId':'bannerId',id=state.room.visual?.[idKey];
   const visual=context?.room.visual;
   if(id&&visual?.[idKey]===id&&typeof visual[key]==='string')assets[id]=visual[key];
  }
  for(const member of state.members){
   const person=context?.room.members?.find(p=>p.id===member.identity.id&&p.avatarId===member.identity.avatarId);
   if(person?.avatarId&&person.avatarUrl)avatars[person.avatarId]=person.avatarUrl;
  }
  return {assets,avatars,signature:JSON.stringify([Object.keys(assets).sort(),Object.keys(avatars).sort()])};
 }
 // Asset requests finish independently of checkpoint delivery. Reuse the existing
 // native authenticated preparation path only when new, referenced hashes arrive.
 refreshAssets(){
  if(this.closed)return;
  for(const r of this.records.values())if(r.prepared===r.state.stateId&&!r.work&&r.artwork!==this.artwork(r).signature)this.observe(r.client,r.state);
 }
 private async prepare(record:RecordState){
  const generation=record.generation;
  while(!this.closed&&record.generation===generation){
   const state=record.state,client=record.client,context=this.options.context(state.roomId);
   if(!context?.joined||context.client!==client||client.identity.id===state.coordinatorId)return;
   const {assets,avatars,signature}=this.artwork(record);
   if(record.prepared===state.stateId&&record.artwork===signature)return;
   try{
    const prepared=await this.options.bridge.prepareSuccession!({state,proof:record.proof,assets,avatars});
    if(this.closed||record.generation!==generation||!this.options.context(state.roomId)?.joined){await this.release(record);return;}
    if(record.state.stateId!==state.stateId)continue;
    if(prepared.roomId!==state.roomId||prepared.peerId!==client.identity.id||prepared.stateId!==state.stateId)throw new Error('Resposta de continuidade inválida.');
    await client.request('successionReady',{roomId:state.roomId,stateId:state.stateId,invitation:prepared.invitation});
    if(record.generation!==generation||this.closed)return;
    record.prepared=state.stateId;record.artwork=signature;record.error=undefined;record.failures=0;clearTimeout(record.retry);record.retry=undefined;
   }catch(error){
    if(!this.closed&&record.generation===generation&&record.state.stateId!==state.stateId)continue;
    record.error=error instanceof Error?error.message:'Não foi possível preparar a continuidade.';
    if(!this.closed&&record.generation===generation&&this.options.context(state.roomId)?.joined){
     if(state.grant.expiresAt<=Date.now()||error instanceof Error&&('code' in error&&['NOT_ALLOWED','UNAUTHORIZED','ROOM_NOT_FOUND'].includes(String(error.code))))return;
     const attempt=record.failures=Math.min(5,(record.failures??0)+1);
     if(!record.retry)record.retry=setTimeout(()=>{
      record.retry=undefined;
      if(!this.closed&&record.generation===generation&&this.options.context(state.roomId)?.joined)this.observe(record.client,record.state);
     },Math.min(15000,1000*2**(attempt-1)));
    }
    return;
   }
  }
 }
 plan(roomId:string){
  const r=this.records.get(roomId),target=r&&successor(r.state);
  if(!r||!target||!r.proof||!r.authority.next||!sameGrant(r.authority.next,r.state.grant)||r.state.grant.expiresAt<=Date.now())return;
  return {state:r.state,target,proof:r.proof,source:r.client};
 }
 private restoredOwner(roomId:string){
  const bookmark=this.bookmarks.get(roomId),context=this.options.context(roomId);
  if(!bookmark||!context||context.client.identity.id!==bookmark.ownerId||!matchesRoom(bookmark,context.room))return;
  const proof=context.client.getSessionProof?.(roomId);
  if(proof&&(validAuthority(bookmark.current)||validAuthority(bookmark.next)))return {bookmark,proof};
 }
 authorized(roomId:string,fingerprint:string,invitation:string):boolean{
  const requested=invitationAuthority(invitation);
  if(!requested||requested.roomId!==roomId||requested.fingerprint!==fingerprint)return false;
  const authority=this.records.get(roomId)?.authority??this.restoredOwner(roomId)?.bookmark;
  return [authority?.current,authority?.next].some(a=>a?.fingerprint===fingerprint&&sameGrant(a,requested));
 }
 proof(roomId:string){return this.records.get(roomId)?.proof??this.restoredOwner(roomId)?.proof;}
 private persistBookmarks(){try{this.options.storage?.setItem(bookmarkKey,JSON.stringify([...this.bookmarks.values()]));}catch{/* In-memory handover remains available. */}}
 private async release(record:RecordState){try{await this.options.bridge.releaseSuccession?.({roomId:record.state.roomId,proof:record.proof});}catch{/* Runtime close also releases its own replicas. */}}
 stop(roomId:string){const r=this.records.get(roomId);if(r){clearTimeout(r.retry);r.retry=undefined;r.generation++;r.prepared=undefined;void this.release(r);}}
 forget(roomId:string){this.stop(roomId);this.records.delete(roomId);this.bookmarks.delete(roomId);this.persistBookmarks();}
 settled(roomId:string){return this.records.get(roomId)?.work??Promise.resolve();}
 close(){this.closed=true;for(const r of this.records.values()){clearTimeout(r.retry);r.generation++;void this.release(r);}this.records.clear();}
}
