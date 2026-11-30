import {PilotClient, type PilotClientPort, type PilotConfig, type PilotSnapshot, type Signal} from './pilot-client';
import {normalizeRoomCode, RoomError, type RoomRecord} from './rooms';
import {type SuccessionState,type SuccessionPreparation,type PreparedSuccession,type ActivatedSuccession} from './succession';
import {RoomSuccession} from './room-succession';
import {InternetGateway, STUN_ONLY_ICE_SERVERS} from './internet-gateway';

export type DirectGrant={roomId:string;code:string;token:string;expiresAt:number;address?:string};
export type DirectRoute={config:PilotConfig;roomId:string;code:string;invitation:string;resumeProof?:string};
export type DirectInternetInfo={url:string;key:string;fingerprint:string;rooms:{roomId:string;code:string;serving:boolean;eligible?:boolean}[]};
export type DirectBridge={
  migrateLegacy?(proofs:string[]):Promise<{resumeToken:string;roomCount:number}|null>;
  authorizeRoomMutation?(payload:{roomId:string;op:string;input?:unknown}):Promise<unknown>;
  updateSavedRoom?(payload:{roomId:string;input:unknown}):Promise<RoomRecord>;
  readImageSource?(crop:string):Promise<{source:string;framing:{x:number;y:number;zoom:number}}|null>;
  saveImageSource?(input:{crop:string;source:string;framing:{x:number;y:number;zoom:number}}):Promise<void>;
  listSavedRooms?():Promise<RoomRecord[]>;
  resumeSavedRoom?(roomId:string):Promise<DirectRoute>;
  internetInfo?():Promise<DirectInternetInfo>;
  connectInternet?(payload:{code:string;roomId?:string}):Promise<DirectRoute>;
  resumeLocalRoom?(roomId:string):Promise<DirectRoute>;
  resumeExistingRoom?(roomId:string):Promise<DirectRoute|null>;
  makeInvite(grant:DirectGrant):Promise<string>;
  connectInvite(invitation:string):Promise<DirectRoute>;
  disconnectInvite?(accessKey:string):Promise<void>;
  prepareSuccession?(payload:SuccessionPreparation):Promise<PreparedSuccession>;
  activateSuccession?(payload:{roomId:string;stateId:string;proof:string}):Promise<ActivatedSuccession>;
  releaseSuccession?(payload:{roomId:string;proof:string}):Promise<void>;
};
type Entry={client:PilotClientPort;invitation?:string;roomId?:string;code?:string;fingerprint?:string;dormant?:boolean;membership?:'joining'|'joined';requests:number;expiry?:ReturnType<typeof setTimeout>;unsub:()=>void;unsignal:()=>void;unsuccession?:()=>void;frozen?:RoomRecord;migration?:Promise<void>;migrationAbort?:AbortController;migrationError?:string};
type FocusIntent={roomId?:string;entry?:Entry;confirmed?:boolean};
type Options={bridge:DirectBridge;createClient?:(config:PilotConfig)=>PilotClientPort;storage?:Pick<Storage,'getItem'|'setItem'>};
const savedKey='oleaf.direct.invites.v1';
const maxConnections=8, maxSaved=32;
function inspectInvite(text:string):{endpoints:{host:string;port:number}[];expiresAt:number;fingerprint?:string;roomId?:string;code?:string}|null{
  try{
    if(!text.startsWith('OLEAF1.')||text.length>4096)return null;
    const value=JSON.parse(atob(text.slice(7).replace(/-/g,'+').replace(/_/g,'/')));
    if(!Array.isArray(value.endpoints)||value.endpoints.length>8||!Number.isSafeInteger(value.expiresAt))return null;
    if(!value.endpoints.every((e:{host?:unknown;port?:unknown})=>typeof e.host==='string'&&e.host.length<=45&&Number.isInteger(e.port)))return null;
    return {endpoints:value.endpoints,expiresAt:value.expiresAt,fingerprint:value.fingerprint,roomId:value.roomId,code:typeof value.code==='string'?value.code:undefined};
  }catch{return null;}
}
export function directInviteInfo(text:string){return inspectInvite(text);}
function sameInvitationAuthority(left:string,right:string){
  try{
    if(left.length>4096||right.length>4096)return false;
    const read=(s:string)=>JSON.parse(atob(s.slice(7).replace(/-/g,'+').replace(/_/g,'/'))),a=read(left),b=read(right);
    return ['fingerprint','roomId','code','token','expiresAt'].every(key=>a[key]!==undefined&&a[key]===b[key]);
  }catch{return false;}
}
function invitationHasGrant(invitation:string,grant:DirectGrant){
  try{
    if(invitation.length>4096)return false;
    const value=JSON.parse(atob(invitation.slice(7).replace(/-/g,'+').replace(/_/g,'/')));
    return value.v===1&&value.roomId===grant.roomId&&value.code===grant.code&&value.token===grant.token&&value.expiresAt===grant.expiresAt;
  }catch{return false;}
}
// Earlier releases stored invitations in insertion order. Keep the newest valid grant for each host/room.
function recentInvitations(values:unknown[]):string[] {
  const seen=new Set<string>(),recent:string[]=[];
  for(let i=values.length-1;i>=0&&recent.length<maxSaved;i--){
    const text=values[i];
    if(typeof text!=='string')continue;
    const info=inspectInvite(text);
    if(!info||info.expiresAt<=Date.now())continue;
    const key=info.fingerprint&&info.roomId?info.fingerprint+'.'+info.roomId:text;
    if(!seen.has(key)){seen.add(key);recent.push(text);}
  }
  return recent.reverse();
}
function directError(error:unknown):RoomError{
  return error instanceof RoomError?error:new RoomError('DIRECT_CONNECTION',error instanceof Error?error.message:'Não foi possível conectar diretamente ao anfitrião.');
}
function shortRoomCode(code:string){return normalizeRoomCode(inspectInvite(code)?.code??code);}

/** Routes metadata/signaling to the app hosting each room; video stays WebRTC. */
export class DirectClient implements PilotClientPort {
  readonly config:PilotConfig;
  readonly identity:PilotClientPort['identity'];
  private local:Entry;
  private entries:Entry[]=[];
  private owners=new Map<string,Entry>();
  private listeners=new Set<()=>void>();
  private signals=new Set<(signal:Signal)=>void>();
  private state:PilotSnapshot;
  private active:string|null=null;
  private focusIntent?:FocusIntent;
  private pendingLocalRooms=new Set<string>();
  private closed=false;
  private opening=new Map<string,Promise<Entry>>();
  private savedAdmissions=new Map<string,Promise<Entry>>();
  private admission=Promise.resolve();
  private saved:string[]=[];
  private create:(config:PilotConfig)=>PilotClientPort;
  private storage?:Options['storage'];
  private restored=false;
  private succession:RoomSuccession;
  private delegatedLocal=new Set<string>();
  private cached=new Map<string,RoomRecord>();
  private refreshTimer?:ReturnType<typeof setInterval>;
  private migrationChecked=false;
  private internet?:InternetGateway;
  private async refreshSaved(){
    if(!this.options.bridge.listSavedRooms)return;
    const rooms=await this.options.bridge.listSavedRooms();if(this.closed)return;
    const next=new Map(rooms.map(room=>{
      if(!this.internet)return [room.id,room] as const;
      const code=inspectInvite(room.code)?.code??room.code;
      return [room.id,{...room,code}] as const;
    }));
    for(const id of this.cached.keys())if(!next.has(id)){
      for(const e of this.entries.filter(e=>e!==this.local&&e.roomId===id))this.pause(e);
      this.entries=this.entries.filter(e=>e===this.local||e.roomId!==id);this.succession.forget(id);
    }
    this.cached=next;this.merge();
  }
  constructor(config:PilotConfig,private options:Options){
    this.config=config;this.create=options.createClient??(c=>new PilotClient(c));
    const bridge=options.bridge;
    if(bridge.internetInfo&&bridge.connectInternet&&bridge.resumeLocalRoom){
      this.internet=new InternetGateway({internetInfo:()=>bridge.internetInfo!(),connectInternet:input=>bridge.connectInternet!(input),resumeLocalRoom:id=>bridge.resumeLocalRoom!(id),resumeExistingRoom:id=>bridge.resumeExistingRoom?.(id)??Promise.resolve(null),disconnectInvite:key=>bridge.disconnectInvite?.(key)??Promise.resolve()});
    }
    try{this.storage=options.storage??globalThis.localStorage;}catch{/* private session only */}
    try{
      const saved:unknown=JSON.parse(this.storage?.getItem(savedKey)??'[]');
      if(Array.isArray(saved))this.saved=recentInvitations(saved);
    }catch{/* malformed or unavailable storage */}
    this.succession=new RoomSuccession({bridge:options.bridge,storage:this.storage,context:id=>{
      const e=this.owners.get(id),room=e&&this.scopedRooms(e).find(r=>r.id===id);
      return e&&room?{client:e.client,room,invitation:e.invitation,joined:!e.dormant&&(!!e.frozen||e.client.getSnapshot().joinedRoomIds.includes(id))}:undefined;
    },needsRecovery:id=>{void this.recoverRoom(id);}});
    this.local=this.attach(this.create(config));this.identity=this.local.client.identity;
    this.state={...this.local.client.getSnapshot(),iceServers:[]};this.merge();
  }
  get supportsRoomVisuals(){return this.local.client.supportsRoomVisuals;}
  get supportsInternetInvites(){return !!this.internet;}
  private get canResume(){return !!(this.internet||this.options.bridge.resumeSavedRoom);}
  getSnapshot=()=>this.state;
  retryRoomAssets=()=>{this.entries.forEach(e=>e.client.retryRoomAssets());};
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
  onSignal=(listener:(signal:Signal)=>void)=>{this.signals.add(listener);return()=>{this.signals.delete(listener);};};
  private attach(client:PilotClientPort,meta:Partial<Entry>={}){
    const entry:Entry={client,requests:0,unsub:()=>{},unsignal:()=>{},...meta};this.entries.push(entry);
    this.wire(entry);
    return entry;
  }
  private wire(entry:Entry){
    const client=entry.client;
    entry.unsub=client.subscribe(()=>{
      if(entry.roomId&&client.getSnapshot().terminalRoomClosure){this.succession.forget(entry.roomId);this.cached.delete(entry.roomId);this.pause(entry);void this.refreshSaved();this.merge();return;}
      if(entry.roomId&&entry.membership&&client.getSnapshot().status!=='connected'&&(this.canResume||this.succession.plan(entry.roomId)))void this.recoverRoom(entry.roomId);
      if(!entry.frozen&&!entry.migration&&entry.roomId&&['error','closed'].includes(client.getSnapshot().status))this.pause(entry);
      this.merge();
    });
    entry.unsignal=client.onSignal(s=>{if(!this.closed&&!entry.dormant&&this.owners.get(s.roomId)===entry)this.signals.forEach(l=>l(s));});
    entry.unsuccession=client.onSuccession?.(state=>{
      if(!this.closed&&!entry.dormant&&this.owners.get(state.roomId)===entry)this.succession.observe(client,state);
    });
    if(entry.expiry)clearTimeout(entry.expiry);
    const expiry=entry.invitation&&directInviteInfo(entry.invitation)?.expiresAt;
    if(expiry&&!this.options.bridge.listSavedRooms)entry.expiry=setTimeout(()=>{this.pause(entry);this.merge();},Math.max(0,expiry-Date.now()));
  }
  private convert(entry:Entry,room:RoomRecord):RoomRecord{
    const cached=this.cached.get(room.id);
    if(cached&&cached.updatedAt>room.updatedAt){
      // A disconnected snapshot must not undo a newer owner-signed local edit.
      const {name,description,kind,capacity,visual,updatedAt}=cached;
      room={...room,name,description,kind,capacity,visual,updatedAt};
    }
    return {...room,selfId:entry.client.identity.id,...(entry.invitation?{code:this.internet?(entry.code??room.code):entry.invitation,connectionError:entry.migrationError||(entry.frozen?'Transferindo a coordenação…':entry.client.getSnapshot().error)||undefined}:{}),
      ...(entry.dormant?{members:[]}:{}),};
  }
  private scopedRooms(entry:Entry){return entry.frozen?[entry.frozen]:entry.client.getSnapshot().rooms.filter(r=>(!entry.roomId||r.id===entry.roomId)&&(entry!==this.local||!this.delegatedLocal.has(r.id)));}
  private release(config:PilotConfig,excluded?:Entry){
    if(!this.entries.some(e=>e!==excluded&&e!==this.local&&!e.dormant&&e.client.config.accessKey===config.accessKey))
      void this.options.bridge.disconnectInvite?.(config.accessKey).catch(()=>{});
  }
  private pause(entry:Entry){
    if(entry===this.local||entry.dormant)return;
    entry.dormant=true;if(entry.expiry)clearTimeout(entry.expiry);
    entry.migrationAbort?.abort();entry.frozen=undefined;
    if(entry.roomId)this.succession.stop(entry.roomId);
    if(this.focusIntent?.entry===entry)this.focusIntent=undefined;
    entry.unsub();entry.unsignal();entry.unsuccession?.();entry.client.close();this.release(entry.client.config);
  }
  private merge=()=>{
    if(!this.local)return;
    const local=this.local.client.getSnapshot();
    this.owners.clear();
    for(const room of local.rooms)this.pendingLocalRooms.delete(room.id);
    for(const id of this.pendingLocalRooms)if(!this.delegatedLocal.has(id))this.owners.set(id,this.local);
    const rooms:RoomRecord[]=[];
    for(const e of this.entries){
      for(const room of this.scopedRooms(e)){
        const owner=this.owners.get(room.id);
        if(owner&&owner!==e)continue;
        this.owners.set(room.id,e);
        rooms.push(this.convert(e,room));
      }
      if(e.roomId){
        if(!this.owners.has(e.roomId))this.owners.set(e.roomId,e);
        const snapshot=e.client.getSnapshot();
        if(snapshot.joinedRoomIds.includes(e.roomId))e.membership='joined';
        else if(!e.frozen&&snapshot.status==='connected'&&e.membership==='joined')e.membership=undefined;
      }
    }
    const joined=[...new Set(this.entries.filter(e=>!e.dormant).flatMap(e=>(e.frozen&&e.roomId?[e.roomId]:e.client.getSnapshot().joinedRoomIds).filter(id=>this.owners.get(id)===e)))];
    for(const cached of this.cached.values())if(!rooms.some(room=>room.id===cached.id))rooms.push({...cached,members:[],connectionError:'Sala salva neste computador. Entre para conectar aos participantes disponíveis.'});
    const intent=this.focusIntent;
    if(intent?.confirmed&&intent.roomId&&joined.includes(intent.roomId)&&this.owners.get(intent.roomId)===intent.entry){
      this.active=intent.roomId;this.focusIntent=undefined;
    }
    if(!joined.includes(this.active??''))this.active=joined.includes(local.activeRoomId??'')?local.activeRoomId:joined[0]??null;
    this.state={...local,rooms,joinedRoomIds:joined,activeRoomId:this.active,iceServers:this.internet?STUN_ONLY_ICE_SERVERS:[],revision:(this.state?.revision??0)+1,
      error:local.error};
    this.listeners.forEach(l=>l());
    this.succession.refreshAssets();
  };
  readRoom=(value:unknown):RoomRecord=>{
    const id=(value as RoomRecord)?.id,entry=this.owners.get(id);
    if(!entry){
      const saved=this.cached.has(id)&&this.state.rooms.find(room=>room.id===id);
      if(saved)return saved;
      throw new RoomError('NOT_FOUND','Esta sala não está disponível. Abra o convite novamente.');
    }
    return this.convert(entry,entry.client.readRoom({...value as RoomRecord,code:entry.code??(value as RoomRecord).code}));
  };
  connect=async()=>{
    if(this.closed)throw new RoomError('CLOSED','Conexão encerrada.');
    if(!this.migrationChecked&&this.options.bridge.migrateLegacy){
      this.migrationChecked=true;const proofs:string[]=[];
      try{const storage=this.storage as Storage|undefined;
        for(let i=0;i<Math.min(storage?.length??0,256)&&proofs.length<32;i++){
          const key=storage!.key(i);if(!key?.startsWith('vila.pilot.session.v1:'))continue;
          const token=JSON.parse(storage!.getItem(key)??'null')?.token;if(typeof token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(token))proofs.push(token);
        }
      }catch{/* Malformed unrelated sessions do not overwrite the local profile. */}
      const legacy=await this.options.bridge.migrateLegacy(proofs);this.assertOpen();if(legacy)this.local.client.resumeSession?.(legacy.resumeToken,false);
    }
    await this.local.client.connect();this.assertOpen();this.internet?.start();this.merge();
    await this.refreshSaved();
    this.assertOpen();
    if(this.options.bridge.listSavedRooms&&!this.refreshTimer)this.refreshTimer=setInterval(()=>{void this.refreshSaved().then(()=>{for(const e of this.entries)if(e.roomId&&e.frozen&&e.migrationError&&!e.migration)void this.recoverRoom(e.roomId);}).catch(()=>{});},15_000);
    if(!this.closed&&!this.restored){
      this.restored=true;
      const latest=this.saved.filter(text=>!this.internet||!this.cached.has(inspectInvite(text)?.roomId??'')).slice(-maxConnections).reverse();
      void (async()=>{for(const text of latest){
        if(this.closed)break;
        if(this.saved.includes(text))await this.open(text).catch(()=>{});
      }})();
    }
  };
  private remember(text:string){
    this.saved=recentInvitations([...this.saved,text]);
    try{this.storage?.setItem(savedKey,JSON.stringify(this.saved));}catch{/* connection works in memory */}
  }
  private open(text:string):Promise<Entry>{
    const found=this.entries.find(e=>!e.dormant&&e.client.getSnapshot().status==='connected'&&(e.invitation===text||(this.internet&&e.code===text)));if(found)return Promise.resolve(found);
    if(this.opening.has(text))return this.opening.get(text)!;
    if(text.length>8192||(!text.startsWith('OLEAF1.')&&!this.internet))return Promise.reject(new RoomError('INVALID_CODE','Cole o convite completo OLEAF1 enviado pelo anfitrião.'));
    if(this.opening.size>=maxConnections)return Promise.reject(new RoomError('BUSY','Aguarde as conexões atuais.'));
    // Different invite texts may refer to the same native route and resume the same session.
    const pending=this.admission.then(()=>this.admit(text)).catch(error=>{throw directError(error);}).finally(()=>this.opening.delete(text));
    this.admission=pending.then(()=>{},()=>{});
    this.opening.set(text,pending);return pending;
  }
  private assertOpen(){
    if(this.closed)throw new RoomError('CLOSED','Conexão encerrada.');
  }
  private previousOwner(roomId:string,fingerprint:string,invitation:string){
    const owner=this.owners.get(roomId);
    if(owner&&(owner===this.local||owner.fingerprint!==fingerprint)&&!this.succession.authorized(roomId,fingerprint,invitation))
      throw new RoomError('INVALID_CODE','Este convite tenta substituir a identificação de outro anfitrião.');
    return owner;
  }
  private assertCurrent(entry:Entry,id:string){
    this.assertOpen();
    if(entry.dormant||this.owners.get(id)!==entry)
      throw new RoomError('NOT_FOUND','Esta sala está desconectada. Abra o convite novamente.');
  }
  private async admit(text:string,redirects=0,expectedRoomId?:string,savedResult?:DirectRoute,recovering?:Entry):Promise<Entry>{
    this.assertOpen();
    const result=savedResult??(this.internet&&!text.startsWith('OLEAF1.')
      ?await this.internet.connectInvite(text)
      :await this.options.bridge.connectInvite(text));
    let client:PilotClientPort|undefined;
    const signal=recovering?.migrationAbort?.signal;
    const cancel=()=>client?.close();
    try{
      this.assertOpen();
      const {roomId,code,invitation}=result;
      if(expectedRoomId&&roomId!==expectedRoomId)throw new RoomError('PROTOCOL','O redirecionamento respondeu com outra sala.');
      const fingerprint=/^oleaf\.direct\.([a-f0-9]{64})\./.exec(result.config.profileScope??'')?.[1];
      if(!fingerprint)throw new RoomError('PROTOCOL','Identidade de conexão inválida.');
      const existing=savedResult?this.owners.get(roomId):this.previousOwner(roomId,fingerprint,invitation);
      if(recovering){
        this.assertCurrent(recovering,roomId);
        signal?.throwIfAborted();
        // Stop the old Pilot's timer before starting a second hello with this membership.
        recovering.unsub();recovering.unsignal();recovering.unsuccession?.();recovering.client.close();
      }
      if(existing&&!savedResult&&!existing.dormant&&existing.client.config.profileScope===result.config.profileScope&&existing.client.config.accessKey===result.config.accessKey){
        if(existing.client.getSnapshot().status!=='connected')await existing.client.reconnect();
        this.assertCurrent(existing,roomId);
        existing.invitation=invitation;existing.code=code;
        this.merge();return existing;
      }
      client=this.create(result.config);
      signal?.addEventListener('abort',cancel,{once:true});
      if(result.resumeProof)client.resumeSession?.(result.resumeProof,true);
      else if(existing&&this.succession.authorized(roomId,fingerprint,invitation)){
        const proof=this.succession.proof(roomId);if(proof)client.resumeSession?.(proof);
      }
      await client.connect();
      this.assertOpen();
      const lookedUp=client.readRoom(await client.request('lookup',{code}));
      if(lookedUp.id!==roomId)throw new RoomError('PROTOCOL','O anfitrião respondeu com outra sala.');
      if(recovering){
        this.assertCurrent(recovering,roomId);
        const joined=client.readRoom(await client.request('join',{code}));
        if(joined.id!==roomId)throw new RoomError('PROTOCOL','A sala respondeu com outra identidade.');
        if(signal)await this.waitJoined(client,roomId,signal);
        this.assertCurrent(recovering,roomId);
        signal?.removeEventListener('abort',cancel);
      }
      this.assertOpen();
      const previous=savedResult?this.owners.get(roomId):this.previousOwner(roomId,fingerprint,invitation);
      const live=this.entries.filter(e=>e!==this.local&&e!==previous&&!e.dormant);
      if(live.length>=maxConnections){
        const preview=live.find(e=>!e.membership&&!e.requests);
        if(!preview)throw new RoomError('BUSY','Conecte até oito anfitriões por vez. Saia de uma sala para liberar a conexão.');
        this.pause(preview);
      }
      if(previous===this.local)this.delegatedLocal.add(roomId);
      else if(previous){this.pause(previous);this.entries=this.entries.filter(e=>e!==previous);}
      const entry=this.attach(client,{invitation,roomId,code,fingerprint,...(recovering?{membership:'joined' as const}:{})});
      while(this.entries.length>40){
        const stale=this.entries.find(e=>e!==this.local&&e.dormant);
        if(!stale)break;
        this.entries=this.entries.filter(e=>e!==stale);
      }
      this.merge();return entry;
    }catch(error){
      client?.close();this.release(result.config);
      if(!recovering&&error instanceof RoomError&&error.code==='ROOM_MOVED'&&error.redirectInvitation&&redirects<4)
        return this.admit(error.redirectInvitation,redirects+1,result.roomId);
      throw error;
    }finally{signal?.removeEventListener('abort',cancel);}
  }
  private forRoom(id:unknown){
    const entry=typeof id==='string'?this.owners.get(id):undefined;
    if(!entry)throw new RoomError('NOT_FOUND','Esta sala está desconectada. Abra o convite novamente.');
    return entry;
  }
  request=async(op:string,data:unknown):Promise<unknown>=>{
    if(this.closed)throw new RoomError('CLOSED','Conexão encerrada.');
    const value=(data??{}) as Record<string,unknown>;
    if(op==='list'){await this.connect();return this.state.rooms;}
    if(op==='create'){
      const intent:FocusIntent|undefined=value.join===false?undefined:{entry:this.local};
      if(intent)this.focusIntent=intent;
      const result=this.local.client.readRoom(await this.local.client.request(op,data));
      this.assertOpen();
      const owner=this.owners.get(result.id);
      if(owner&&owner!==this.local)throw new RoomError('PROTOCOL','A sala já pertence a outro anfitrião.');
      this.pendingLocalRooms.add(result.id);
      if(intent){intent.roomId=result.id;intent.confirmed=true;}
      this.merge();return result;
    }
    if(op==='lookup'||op==='join'){
      let code=typeof value.code==='string'?value.code.trim():'';
      if(this.internet&&!code.startsWith('OLEAF1.'))code=normalizeRoomCode(code);
      const intent:FocusIntent={};
      if(op==='join')this.focusIntent=intent;
      const visible=this.state.rooms.find(room=>room.code===code),cached=[...this.cached.values()].find(room=>room.code===code||room.id===visible?.id);
      const roomId=visible?.id??cached?.id;
      const current=roomId?this.owners.get(roomId):undefined;
      let entry:Entry|undefined;
      let recovered=false;
      intent.roomId=roomId;
      if(current?.roomId&&!current.dormant&&(current.migration||current.frozen)){
        const id=current.roomId;
        await this.recoverRoom(id);
        entry=this.forRoom(id);this.assertCurrent(entry,id);
        if(entry.frozen)throw new RoomError('DIRECT_CONNECTION',entry.migrationError??'Não foi possível retomar a sala.');
        recovered=entry.client.getSnapshot().joinedRoomIds.includes(id);
      }else if(current&&roomId&&!current.dormant&&current.client.getSnapshot().joinedRoomIds.includes(roomId))entry=current;
      else if(this.internet&&current&&current!==this.local&&!current.dormant&&!current.migration&&current.client.getSnapshot().status==='connected')entry=current;
      else if(cached&&this.canResume){
        entry=await this.savedEntry(cached.id);
      }else if(code.startsWith('OLEAF1.'))entry=await this.open(code);
      else {
        entry=this.entries.find(e=>!e.dormant&&this.scopedRooms(e).some(r=>r.code===code&&this.owners.get(r.id)===e&&(!this.internet||e===this.local||e.client.getSnapshot().status==='connected')));
        if(!entry&&this.internet)entry=await this.open(code);
      }
      if(!entry)throw new RoomError('INVALID_CODE','Use o convite completo enviado pelo anfitrião.');
      if(entry.roomId)this.assertCurrent(entry,entry.roomId);
      intent.entry=entry;intent.roomId=entry.roomId;
      entry.requests++;
      try{
        const room=entry.client.readRoom(await entry.client.request(recovered&&op==='join'?'lookup':op,{...value,code:entry.code??code}));
        if(entry.roomId&&room.id!==entry.roomId)throw new RoomError('PROTOCOL','O anfitrião respondeu com outra sala.');
        this.assertCurrent(entry,room.id);
        if(op==='join'){
          if(entry.roomId&&!entry.membership)entry.membership='joining';
          intent.roomId=room.id;intent.confirmed=true;
        }
        if(entry.invitation)this.remember(entry.invitation);
        this.merge();return this.convert(entry,room);
      }catch(error){
        if(error instanceof RoomError&&error.code==='ROOM_MOVED'&&error.redirectInvitation&&value.redirected!==true)
        {
          const roomId=entry.roomId??this.scopedRooms(entry).find(r=>r.code===code)?.id;
          if(!roomId||inspectInvite(error.redirectInvitation)?.roomId!==roomId)throw new RoomError('PROTOCOL','O redirecionamento respondeu com outra sala.');
          return this.request(op,{...value,code:error.redirectInvitation,redirected:true});
        }
        throw error;
      }finally{entry.requests--;}
    }
    const id=(value.roomId??value.id) as string;
    const current=this.owners.get(id);
    if(op==='update'&&(!current||current.dormant||current.frozen||current.client.getSnapshot().status!=='connected')&&this.cached.has(id)&&this.options.bridge.updateSavedRoom){
      // Native storage checks ownership and persists the signed edit before replying.
      const result=await this.options.bridge.updateSavedRoom({roomId:id,input:value.input});
      this.assertOpen();await this.refreshSaved();return result;
    }
    const entry=this.forRoom(id);
    this.assertCurrent(entry,id);
    if((op==='leave'||op==='delete')&&this.focusIntent?.roomId===id)this.focusIntent=undefined;
    if(op==='leave'){
      this.succession.stop(id);
      if(entry.frozen){this.pause(entry);this.merge();return null;}
    }
    if(entry.migration)await entry.migration;
    const ownerAuthority=(op==='update'||op==='remove')&&this.options.bridge.authorizeRoomMutation?await this.options.bridge.authorizeRoomMutation({roomId:id,op,input:value.input}):undefined;
    const result=await entry.client.request(op,ownerAuthority?{...value,ownerAuthority}:data);
    if(op==='remove'){this.cached.delete(id);this.pendingLocalRooms.delete(id);this.succession.forget(id);await this.refreshSaved();}
    if(op==='leave'&&entry!==this.local){this.pause(entry);this.merge();}
    if(op==='delete'&&entry===this.local)this.pendingLocalRooms.delete(id);
    return result;
  };
  createInvitation=async(roomId:string,address?:string)=>{
    this.assertOpen();
    if(this.internet&&address===undefined){
      const room=this.state.rooms.find(room=>room.id===roomId);
      if(!room)throw new RoomError('NOT_FOUND','Esta sala não está mais salva.');
      const code=shortRoomCode(this.owners.get(roomId)?.code??this.cached.get(roomId)?.code??room.code);
      try{
        await this.internet.publishRoom(roomId,code);
      }catch(error){throw directError(error);}
      this.assertOpen();
      if(!this.state.rooms.some(room=>room.id===roomId&&shortRoomCode(room.code)===code))throw new RoomError('NOT_FOUND','Esta sala não está mais salva.');
      return code;
    }
    const entry=this.forRoom(roomId);
    if(entry.migration)await entry.migration;
    if(entry!==this.local){
      if(!entry.invitation)throw new RoomError('NOT_ALLOWED','Peça um convite a quem está na sala.');
      try{
        const grant=await entry.client.request('invite',{roomId}) as DirectGrant;
        const template=JSON.parse(atob(entry.invitation.slice(7).replace(/-/g,'+').replace(/_/g,'/')));
        const invitation='OLEAF1.'+btoa(JSON.stringify({...template,...grant})).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
        entry.invitation=invitation;this.remember(invitation);return invitation;
      }catch(error){if((inspectInvite(entry.invitation)?.expiresAt??0)>Date.now())return entry.invitation;throw error;}
    }
    const grant=await entry.client.request('invite',{roomId}) as DirectGrant;
    return this.options.bridge.makeInvite({...grant,...(address?.trim()?{address:address.trim()}:{})}).catch(error=>{throw directError(error);});
  };
  focusRoom=async(roomId:string)=>{
    const entry=this.forRoom(roomId);
    this.assertCurrent(entry,roomId);
    const intent:FocusIntent={roomId,entry};this.focusIntent=intent;
    await entry.client.focusRoom(roomId);
    this.assertCurrent(entry,roomId);
    intent.confirmed=true;this.merge();
  };
  setName=async(name:string)=>{
    await this.local.client.setName(name);
    await Promise.allSettled(this.entries.filter(e=>e!==this.local&&!e.dormant).map(e=>e.client.setName(name)));this.merge();
  };
  setAvatar=async(data:string|null)=>{
    await this.local.client.setAvatar(data);
    await Promise.allSettled(this.entries.filter(e=>e!==this.local&&!e.dormant).map(e=>e.client.setAvatar(data)));this.merge();
  };
  private async resumeSavedRoom(roomId:string){
    if(!this.internet)return this.options.bridge.resumeSavedRoom!(roomId);
    const code=this.owners.get(roomId)?.code??this.cached.get(roomId)?.code??this.state.rooms.find(room=>room.id===roomId)?.code??'';
    try{return await this.internet.resumeSavedRoom(roomId,shortRoomCode(code));}catch(error){throw directError(error);}
  }
  private savedEntry(roomId:string,recovering?:Entry){
    const pending=this.savedAdmissions.get(roomId);
    if(pending)return pending;
    const task=this.resumeSavedRoom(roomId).then(result=>{
      if(this.closed||recovering?.dormant){this.release(result.config);throw new RoomError('CLOSED','Retomada cancelada.');}
      return this.admit(result.invitation,0,roomId,result,recovering);
    }).finally(()=>this.savedAdmissions.delete(roomId));
    this.savedAdmissions.set(roomId,task);return task;
  }
  recoverRoom=(roomId:string):Promise<void>=>{
    const entry=this.owners.get(roomId),plan=this.succession.plan(roomId);
    if(entry?.migration)return entry.migration;
    if(this.canResume&&(this.internet||!plan)&&entry&&entry!==this.local&&!entry.dormant&&entry.membership){
      entry.frozen??=this.state.rooms.find(room=>room.id===roomId);entry.migrationError=undefined;
      entry.migrationAbort=new AbortController();
      const migration=this.savedEntry(roomId,entry).then(()=>{}).catch(error=>{entry.migrationError=error instanceof Error?error.message:'Não foi possível retomar a sala.';void this.refreshSaved().catch(()=>{});}).finally(()=>{entry.migration=undefined;this.merge();});
      entry.migration=migration;return migration;
    }
    if(!entry||entry===this.local||entry.dormant||!plan||!this.options.bridge.activateSuccession||!entry.membership)return Promise.resolve();
    const room=entry.frozen??this.state.rooms.find(r=>r.id===roomId);
    if(!room||!this.state.joinedRoomIds.includes(roomId))return Promise.resolve();
    const abort=new AbortController();entry.migrationAbort=abort;entry.frozen=room;entry.migrationError=undefined;
    entry.unsub();entry.unsignal();entry.unsuccession?.();entry.client.close();this.release(entry.client.config,entry);
    const migration=Promise.resolve().then(()=>this.transfer(entry,plan,abort.signal)).catch(async error=>{
      if(this.canResume&&!abort.signal.aborted&&!this.closed){try{await this.savedEntry(roomId,entry);return;}catch(failure){entry.migrationError=failure instanceof Error?failure.message:'Não foi possível retomar a sala.';return;}}
      if(!abort.signal.aborted&&!this.closed)entry.migrationError=error instanceof Error?error.message:'Não foi possível transferir a coordenação.';
    }).finally(()=>{if(entry.migration===migration){entry.migration=undefined;this.merge();}});
    entry.migration=migration;this.merge();return migration;
  };
  private async transfer(entry:Entry,plan:NonNullable<ReturnType<RoomSuccession['plan']>>,signal:AbortSignal){
    const {state,target,proof}=plan,roomId=state.roomId,self=entry.client.identity.id;
    const valid=()=>{if(signal.aborted||this.closed||entry.dormant||this.owners.get(roomId)!==entry)throw new RoomError('CLOSED','Troca cancelada.');};
    valid();
    // A guest's broken socket is not evidence that the coordinator has stopped.
    const primary=!state.delegated?await this.restorePrimary(entry,plan,signal):false;
    if(primary===true)return;
    valid();await this.succession.settled(roomId);valid();
    let invitation=typeof primary==='string'?primary:target.invitation;
    if(target.peerId===self&&(typeof primary!=='string'||sameInvitationAuthority(primary,target.invitation))){
      const active=await this.options.bridge.activateSuccession!({roomId,stateId:state.stateId,proof});valid();
      if(active.roomId!==roomId||active.peerId!==self)throw new RoomError('PROTOCOL','O sucessor respondeu com outra sala.');
      invitation=active.invitation;
    }
    const deadline=Date.now()+16000;let failure:unknown;
    do{
      let client:PilotClientPort|undefined,config:PilotConfig|undefined,unlisten:(()=>void)|undefined;
      try{
        valid();const result=await this.options.bridge.connectInvite(invitation);config=result.config;valid();
        const expected=inspectInvite(invitation)?.fingerprint,actual=inspectInvite(result.invitation)?.fingerprint;
        if(result.roomId!==roomId||!expected||expected!==actual||!sameInvitationAuthority(invitation,result.invitation))throw new RoomError('PROTOCOL','A identidade ou concessão do sucessor difere do plano autorizado.');
        client=this.create(config);if(!client.resumeSession)throw new RoomError('UPDATE_REQUIRED','Atualize os participantes para usar a continuidade da sala.');
        client.resumeSession(proof);const states:SuccessionState[]=[];unlisten=client.onSuccession?.(s=>states.push(s));
        await client.connect();valid();
        const current=client.readRoom(await client.request('join',{code:result.code}));valid();
        await this.waitJoined(client,roomId,signal);valid();
        if(current.id!==roomId||current.ownerId!==state.room.ownerId||client.identity.id!==self)throw new RoomError('PROTOCOL','Não foi possível preservar a identidade da sala.');
        unlisten?.();unlisten=undefined;
        entry.client=client;entry.invitation=result.invitation;entry.code=result.code;entry.fingerprint=actual;entry.frozen=undefined;entry.migrationError=undefined;
        this.wire(entry);this.remember(result.invitation);this.merge();
        for(const s of states)if(s.roomId===roomId)this.succession.observe(client,s);
        return;
      }catch(error){unlisten?.();client?.close();if(config)this.release(config);failure=error;if(signal.aborted||this.closed)throw error;}
      await new Promise<void>(resolve=>setTimeout(resolve,350));
    }while(Date.now()<deadline);
    throw new RoomError('DIRECT_CONNECTION','A sala mantém as conexões existentes, mas não foi possível alcançar o sucessor. Confira a conexão e tente novamente. '+(failure instanceof Error?failure.message:''));
  }
  private async restorePrimary(entry:Entry,plan:NonNullable<ReturnType<RoomSuccession['plan']>>,signal:AbortSignal){
    const invitation=entry.invitation,original=invitation?inspectInvite(invitation):undefined,proof=entry.client.getSessionProof?.();
    if(!invitation||!original?.fingerprint||!proof)return false;
    let client:PilotClientPort|undefined,config:PilotConfig|undefined,off:(()=>void)|undefined,authenticated=false;
    try{
      const result=await this.options.bridge.connectInvite(invitation);config=result.config;
      if(signal.aborted||this.closed||entry.dormant||result.roomId!==plan.state.roomId||!sameInvitationAuthority(invitation,result.invitation))throw new Error('Troca cancelada.');
      client=this.create(config);client.resumeSession?.(proof,false);const states:SuccessionState[]=[];off=client.onSuccession?.(s=>states.push(s));
      await client.connect();
      authenticated=true;
      const room=client.readRoom(await client.request('join',{code:result.code}));
      await this.waitJoined(client,plan.state.roomId,signal);
      if(signal.aborted||this.closed||entry.dormant||client.getSnapshot().status!=='connected'||room.id!==plan.state.roomId||room.ownerId!==plan.state.room.ownerId||client.identity.id!==entry.client.identity.id)throw new Error('Retomada inválida.');
      off?.();off=undefined;entry.client=client;entry.invitation=result.invitation;entry.fingerprint=original.fingerprint;entry.code=result.code;entry.frozen=undefined;entry.migrationError=undefined;
      this.wire(entry);this.merge();for(const state of states)this.succession.observe(client,state);return true;
    }catch(error){
      off?.();client?.close();if(config)this.release(config);
      if(error instanceof RoomError&&error.code==='ROOM_MOVED'&&error.redirectInvitation){
        if(!invitationHasGrant(error.redirectInvitation,plan.state.grant))throw new RoomError('PROTOCOL','O redirecionamento alterou a concessão da sala.');
        return error.redirectInvitation;
      }
      const transportError=!authenticated&&(error instanceof RoomError?['DISCONNECTED','TIMEOUT'].includes(error.code):error instanceof Error&&/não foi possível alcançar a sala/i.test(error.message));
      if(transportError)return false;
      throw error;
    }
  }
  private waitJoined(client:PilotClientPort,roomId:string,signal:AbortSignal):Promise<void>{
    if(client.getSnapshot().joinedRoomIds.includes(roomId))return Promise.resolve();
    return new Promise((resolve,reject)=>{
      let off=()=>{};
      const finish=(error?:Error)=>{clearTimeout(timer);off();signal.removeEventListener('abort',cancel);error?reject(error):resolve();};
      const cancel=()=>finish(new RoomError('CLOSED','Troca cancelada.'));
      const timer=setTimeout(()=>finish(new RoomError('TIMEOUT','O coordenador não confirmou a presença na sala.')),3500);
      const check=()=>{const state=client.getSnapshot();if(state.joinedRoomIds.includes(roomId))finish();else if(state.terminalRoomClosure||state.status==='closed'||state.status==='error')finish(new RoomError('CLOSED','A coordenação foi encerrada.'));};
      off=client.subscribe(check);signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();else check();
    });
  }
  reconnect=async()=>{await Promise.allSettled(this.entries.filter(e=>!e.dormant).map(e=>e.frozen&&e.roomId?this.recoverRoom(e.roomId):e.client.reconnect()));this.merge();};
  close=()=>{
    if(this.closed)return;
    this.closed=true;this.focusIntent=undefined;this.succession.close();
    this.internet?.close();
    if(this.refreshTimer)clearInterval(this.refreshTimer);
    this.entries.forEach(e=>{
      if(e===this.local){e.unsub();e.unsignal();e.client.close();}
      else this.pause(e);
    });
    this.merge();
  };
}
