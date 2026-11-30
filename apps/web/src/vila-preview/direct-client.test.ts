import { describe, it, expect, vi } from 'vitest';
import { DirectClient } from './direct-client';
import { InternetGateway, STUN_ONLY_ICE_SERVERS } from './internet-gateway';
import type { PilotClient, PilotConfig, PilotSnapshot, Signal } from './pilot-client';
import { RemoteRoomService } from './remote-room-service';

const config: PilotConfig = {signalUrl:'ws://127.0.0.1:1234/signal',accessKey:'a'.repeat(32),direct:true};
function fake(id:string, clientConfig=config) {
  let snapshot:PilotSnapshot={status:'connected',rooms:[],activeRoomId:null,joinedRoomIds:[],revision:0,error:'',iceServers:[],name:id};
  const listeners=new Set<()=>void>();
  const signals=new Set<(s:Signal)=>void>();
  const client={identity:{id,name:id,initials:id,color:'gold'}, config:clientConfig,supportsRoomVisuals:true,
    getSnapshot:()=>snapshot,subscribe:(l:()=>void)=>{listeners.add(l);return()=>listeners.delete(l)},onSignal:(l:(s:Signal)=>void)=>{signals.add(l);return()=>signals.delete(l);},
    connect:vi.fn(async()=>{}),request:vi.fn(async(op:string)=> op==='list'? snapshot.rooms : snapshot.rooms[0]),
    readRoom:(v:unknown)=>v,close:vi.fn(),reconnect:vi.fn(async()=>{}),setName:vi.fn(async()=>{}),setAvatar:vi.fn(async()=>{}),focusRoom:vi.fn(async()=>{}),
  } as unknown as PilotClient;
  return {client,signal:(s:Signal)=>signals.forEach(l=>l(s)),emit:(next:Partial<PilotSnapshot>)=>{snapshot={...snapshot,...next};listeners.forEach(l=>l())}};
}
const room=(id:string,ownerId:string)=>({id,ownerId,code:'ABCDEFGH',name:'Sala '+id,description:'',kind:'screen' as const,capacity:6,createdAt:1,updatedAt:1,members:[{id:ownerId,name:ownerId,initials:'AB',color:'gold'}]});
describe('independent direct clients',()=>{
 it('routes rooms to independent hosts and preserves their self identity',async()=>{
   const a=fake('self-a'),b=fake('self-b');a.emit({rooms:[room('a','self-a')],joinedRoomIds:['a'],activeRoomId:'a'});
   b.emit({rooms:[room('b','host-b')],joinedRoomIds:['b'],activeRoomId:'b'});
   const bridge={connectInvite:vi.fn(async()=>({config:{...config,profileScope:'oleaf.direct.'+'a'.repeat(64)+'.b.grant'},roomId:'b',code:'ABCDEFGH',invitation:'OLEAF1.invite'})),makeInvite:vi.fn()};
   const d=new DirectClient(config,{bridge,createClient:c=>c.profileScope?b.client:a.client,storage:undefined});
   await d.connect();await d.request('join',{code:'OLEAF1.invite'});
   const receive=vi.fn();d.onSignal(receive);
   b.signal({roomId:'a',from:'host-b',kind:'offer',payload:{type:'offer',sdp:'fake'}});
   expect(receive).not.toHaveBeenCalled();
   b.signal({roomId:'b',from:'host-b',kind:'offer',payload:{type:'offer',sdp:'fake'}});
   expect(receive).toHaveBeenCalledOnce();
   expect(d.getSnapshot().rooms.find(r=>r.id==='b')?.selfId).toBe('self-b');
   expect(d.getSnapshot().joinedRoomIds.sort()).toEqual(['a','b']);
   await d.request('sharing',{roomId:'b',sharing:true});
   expect(b.client.request).toHaveBeenLastCalledWith('sharing',{roomId:'b',sharing:true});
   b.emit({status:'reconnecting',joinedRoomIds:[],error:'Host fora'});
   expect(d.getSnapshot().joinedRoomIds).toEqual(['a']);expect(d.getSnapshot().status).toBe('connected');
   expect(d.getSnapshot().error).toBe('');
   await d.request('create',{name:'Nova'});expect(a.client.request).toHaveBeenLastCalledWith('create',{name:'Nova'});
   d.close();expect(a.client.close).toHaveBeenCalled();expect(b.client.close).toHaveBeenCalled();
 });
 it('rejects room and signal injection beyond the invitation and releases a left remote route',async()=>{
   const a=fake('self-a'),b=fake('self-b');a.emit({rooms:[room('a','self-a')],joinedRoomIds:['a']});b.emit({rooms:[room('b','host-b')]});
   const bridge={connectInvite:vi.fn(async()=>({config:{...config,profileScope:'oleaf.direct.'+'a'.repeat(64)+'.b.grant'},roomId:'b',code:'ABCDEFGH',invitation:'OLEAF1.invite'})),makeInvite:vi.fn(),disconnectInvite:vi.fn(async()=>{})};
   const d=new DirectClient(config,{bridge,createClient:c=>c.profileScope?b.client:a.client});
   await d.connect();await d.request('join',{code:'OLEAF1.invite'});
   b.emit({rooms:[room('b','host-b'),room('injected','host-b'),room('a','host-b')],joinedRoomIds:['a','b','injected']});
   expect(d.getSnapshot().rooms.map(r=>r.id).sort()).toEqual(['a','b']);
   expect(d.getSnapshot().rooms.find(r=>r.id==='a')?.ownerId).toBe('self-a');
   expect(d.getSnapshot().joinedRoomIds.sort()).toEqual(['a','b']);
   await d.request('leave',{roomId:'b'});
   expect(b.client.close).toHaveBeenCalled();expect(bridge.disconnectInvite).toHaveBeenCalled();
   d.close();
 });
 it('does not fall back to the local coordinator for unknown room operations',async()=>{
   const a=fake('a'),bridge={connectInvite:vi.fn(),makeInvite:vi.fn()};
   const d=new DirectClient(config,{bridge,createClient:()=>a.client,storage:undefined});
   await d.connect();await expect(d.request('signal',{roomId:'unknown'})).rejects.toThrow();
   expect(a.client.request).not.toHaveBeenCalled();d.close();
 });
  it('does not recreate saved-room polling after closure during saved-room discovery',async()=>{
    vi.useFakeTimers();
    const local=fake('local'),pending=gate<never[]>(),started=gate<void>();
    const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(),listSavedRooms:vi.fn(()=>{started.resolve();return pending.promise;})};
    const direct=new DirectClient(config,{bridge,createClient:()=>local.client});
    try {
      const connecting=direct.connect().catch(error=>error);
      await started.promise;direct.close();pending.resolve([]);
      const result=await connecting;
      await vi.advanceTimersByTimeAsync(30_000);
      expect(bridge.listSavedRooms).toHaveBeenCalledOnce();
      expect(result).toMatchObject({code:'CLOSED'});
    } finally {direct.close();vi.clearAllTimers();vi.useRealTimers();}
  });
  it('does not start the local transport after closure during legacy migration',async()=>{
    const local=fake('local'),pending=gate<null>();
    const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(),migrateLegacy:vi.fn(()=>pending.promise)};
    const direct=new DirectClient(config,{bridge,createClient:()=>local.client});
    try {
      const connecting=direct.connect().catch(error=>error);
      direct.close();pending.resolve(null);const result=await connecting;
      expect(local.client.connect).not.toHaveBeenCalled();
      expect(result).toMatchObject({code:'CLOSED'});
    } finally {direct.close();}
  });
});

function peer(n:number, id='room-'+n) {
  const fingerprint=n.toString(16).padStart(64,'0');
  const invite='OLEAF1.'+btoa(JSON.stringify({fingerprint,roomId:id,endpoints:[{host:'127.0.0.1',port:4321}],expiresAt:Date.now()+86400000})).replace(/=+$/,'');
  const route={...config,accessKey:'key-'+n,profileScope:'oleaf.direct.'+fingerprint+'.'+id+'.grant'};
  const remote=fake('self-'+n,route);
  const record=room(id,'host-'+n);
  remote.emit({rooms:[record]});
  return {...remote,id,invite,record,result:{config:route,roomId:id,code:record.code,invitation:invite}};
}
function setup(peers:ReturnType<typeof peer>[], saved:string[]=[]) {
  const local=fake('local');
  local.emit({rooms:[room('local','local')],joinedRoomIds:['local'],activeRoomId:'local'});
  let stored=JSON.stringify(saved);
  const storage={getItem:()=>stored,setItem:(_key:string,value:string)=>{stored=value;}};
  const bridge={
    connectInvite:vi.fn(async (text:string)=>{
      const match=peers.find(p=>p.invite===text);
      if(!match)throw new Error('Host offline');
      return match.result;
    }),
    disconnectInvite:vi.fn(async (_key:string)=>{}),makeInvite:vi.fn(),
  };
  const direct=new DirectClient(config,{bridge,storage,createClient:c=>peers.find(p=>p.result.config===c)?.client??local.client});
  return {direct,local,bridge,stored:()=>JSON.parse(stored) as string[]};
}
function gate<T>() {
  let resolve!:(value:T)=>void;
  const promise=new Promise<T>(done=>{resolve=done;});
  return {promise,resolve};
}
describe('internet room admission', () => {
  it('publishes a cached guest invitation after restart without opening or joining the room',async()=>{
    const local=fake('local'),saved={...room('saved-guest','owner'),selfId:'guest',members:[],offline:true};
    const start=vi.spyOn(InternetGateway.prototype,'start').mockImplementation(()=>{});
    const publish=vi.spyOn(InternetGateway.prototype,'publishRoom').mockResolvedValue(undefined);
    const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(),internetInfo:vi.fn(),connectInternet:vi.fn(),resumeLocalRoom:vi.fn(),listSavedRooms:vi.fn(async()=>[saved])};
    const direct=new DirectClient(config,{bridge,createClient:()=>local.client});
    try{
      await direct.connect();
      expect(await direct.createInvitation(saved.id)).toBe(saved.code);
      expect(publish).toHaveBeenCalledExactlyOnceWith(saved.id,saved.code);
      expect(direct.getSnapshot().joinedRoomIds).toEqual([]);
      expect(bridge.connectInternet).not.toHaveBeenCalled();expect(bridge.resumeLocalRoom).not.toHaveBeenCalled();expect(local.client.request).not.toHaveBeenCalled();
    }finally{direct.close();start.mockRestore();publish.mockRestore();}
  });
  it('saves an offline owner card through native storage without joining or discovering a coordinator', async () => {
    const local=fake('local');
    let saved={...room('saved','owner'),selfId:'owner',members:[],offline:true};
    const updateSavedRoom=vi.fn(async({input}:{input:unknown})=>{saved={...saved,...input as {name:string},updatedAt:2};return saved;});
    const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(),listSavedRooms:vi.fn(async()=>[saved]),updateSavedRoom};
    const direct=new DirectClient(config,{bridge,createClient:()=>local.client});
    try {
      const service=new RemoteRoomService(direct);await service.list();
      const result=await service.update(saved.id,{name:'Novo título',description:'Descrição nova',kind:'screen'});
      expect(result.name).toBe('Novo título');
      expect(direct.getSnapshot().rooms[0]?.name).toBe('Novo título');
      expect(direct.getSnapshot().joinedRoomIds).toEqual([]);
      expect(updateSavedRoom).toHaveBeenCalledExactlyOnceWith({roomId:saved.id,input:{name:'Novo título',description:'Descrição nova',kind:'screen'}});
      expect(bridge.connectInvite).not.toHaveBeenCalled();expect(local.client.request).not.toHaveBeenCalled();
      updateSavedRoom.mockRejectedValueOnce(new Error('Falha ao gravar'));
      await expect(service.update(saved.id,{name:'Não salvo',description:'',kind:'screen'})).rejects.toThrow('Falha ao gravar');
      expect(direct.getSnapshot().rooms[0]?.name).toBe('Novo título');
      await expect(service.update('unknown',{name:'Outra sala',description:'',kind:'screen'})).rejects.toThrow();
      expect(updateSavedRoom).toHaveBeenCalledTimes(2);
    } finally {direct.close();}
  });

  it('lists saved offline rooms with their short code even before a coordinator is available', async () => {
    const local=fake('local'),record=room('saved','owner');
    const oldInvite='OLEAF1.'+btoa(JSON.stringify({code:record.code,endpoints:[],expiresAt:Date.now()+1000})).replace(/=+$/,'');
    const start=vi.spyOn(InternetGateway.prototype,'start').mockImplementation(()=>{});
    const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(),internetInfo:vi.fn(),connectInternet:vi.fn(),resumeLocalRoom:vi.fn(),
      listSavedRooms:vi.fn(async()=>[{...record,code:oldInvite,members:[],offline:true}])};
    const direct=new DirectClient(config,{bridge,createClient:()=>local.client});
    try {
      const records=await new RemoteRoomService(direct).list();
      expect(records).toEqual([expect.objectContaining({id:record.id,code:record.code,offline:true,members:[]})]);
      expect(bridge.connectInternet).not.toHaveBeenCalled();
    } finally {direct.close(); start.mockRestore();}
  });

  it('saves a disconnected room after leaving and keeps the new metadata over the dormant snapshot',async()=>{
    const local=fake('local'),remote=peer(81,'left-room');
    let saved={...remote.record,selfId:remote.client.identity.id,code:remote.invite,members:[],offline:true};
    const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(async()=>remote.result),listSavedRooms:vi.fn(async()=>[saved]),
      updateSavedRoom:vi.fn(async({input}:{input:unknown})=>{saved={...saved,...input as {name:string},updatedAt:20};return saved;})};
    const direct=new DirectClient(config,{bridge,createClient:c=>c===remote.result.config?remote.client:local.client});
    try {
      await direct.connect();await direct.request('join',{code:remote.invite});await direct.request('leave',{roomId:remote.id});
      vi.mocked(remote.client.request).mockClear();
      const result=await new RemoteRoomService(direct).update(remote.id,{name:'Editada depois de sair',description:'',kind:'screen'});
      expect(result.name).toBe('Editada depois de sair');
      expect(direct.getSnapshot().rooms.find(r=>r.id===remote.id)?.name).toBe('Editada depois de sair');
      expect(remote.client.request).not.toHaveBeenCalled();expect(direct.getSnapshot().joinedRoomIds).toEqual([]);
    } finally {direct.close();}
  });

  it('admits normalized short codes and applies the native membership proof', async () => {
    const local=fake('local'), remote=peer(78,'internet-room'), resumeSession=vi.fn();
    remote.client.resumeSession=resumeSession;
    const start=vi.spyOn(InternetGateway.prototype,'start').mockImplementation(()=>{});
    const ready=vi.spyOn(InternetGateway.prototype,'ensureOnline').mockResolvedValue(undefined);
    const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(),internetInfo:vi.fn(),
      connectInternet:vi.fn(async()=>({...remote.result,resumeProof:'c'.repeat(43)})),resumeLocalRoom:vi.fn()};
    const direct=new DirectClient(config,{bridge,createClient:c=>c===remote.result.config?remote.client:local.client});
    try {
      await direct.connect();
      const admitted=direct.readRoom(await direct.request('lookup',{code:' abcD-efgh '}));
      await direct.request('join',{code:admitted.code});
      expect(start).toHaveBeenCalledOnce();
      expect(ready).toHaveBeenCalledOnce();
      expect(bridge.connectInternet).toHaveBeenCalledExactlyOnceWith({code:'ABCDEFGH'});
      expect(bridge.connectInvite).not.toHaveBeenCalled();
      expect(resumeSession).toHaveBeenCalledWith('c'.repeat(43),true);
      expect(admitted.code).toBe('ABCDEFGH');
      expect(direct.getSnapshot().iceServers).toEqual(STUN_ONLY_ICE_SERVERS);
    } finally {direct.close(); start.mockRestore(); ready.mockRestore();}
  });

  it('copies a local room code only after its coordinator is published', async () => {
    const local=fake('local');
    local.emit({rooms:[room('local','local')],joinedRoomIds:['local']});
    const published=gate<void>(), start=vi.spyOn(InternetGateway.prototype,'start').mockImplementation(()=>{});
    const publish=vi.spyOn(InternetGateway.prototype,'publishRoom').mockImplementation(()=>published.promise);
    const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(),internetInfo:vi.fn(),connectInternet:vi.fn(),resumeLocalRoom:vi.fn()};
    const direct=new DirectClient(config,{bridge,createClient:()=>local.client});
    try {
      const copied=vi.fn(), invitation=direct.createInvitation('local').then(copied);
      await vi.waitFor(()=>expect(publish).toHaveBeenCalledWith('local','ABCDEFGH'));
      expect(copied).not.toHaveBeenCalled();
      published.resolve(); await invitation;
      expect(copied).toHaveBeenCalledWith('ABCDEFGH');
      expect(bridge.makeInvite).not.toHaveBeenCalled();
    } finally {direct.close(); start.mockRestore(); publish.mockRestore();}
  });
  it('reopens an explicit LAN invitation after a short-code preview loses its transport',async()=>{
    const local=fake('local'),remote=peer(79),lanConfig={...remote.result.config,accessKey:'pinned-lan'},lan=fake('member',lanConfig);
    lan.emit({rooms:[remote.record]});
    const start=vi.spyOn(InternetGateway.prototype,'start').mockImplementation(()=>{});
    const ready=vi.spyOn(InternetGateway.prototype,'ensureOnline').mockResolvedValue(undefined);
    const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(async()=>({...remote.result,config:lanConfig})),
      internetInfo:vi.fn(),connectInternet:vi.fn(async()=>remote.result),resumeLocalRoom:vi.fn()};
    const direct=new DirectClient(config,{bridge,createClient:c=>c===lanConfig?lan.client:c===remote.result.config?remote.client:local.client});
    try{
      await direct.connect();await direct.request('lookup',{code:remote.record.code});
      remote.emit({status:'reconnecting',joinedRoomIds:[]});
      await direct.request('lookup',{code:remote.invite});
      expect(bridge.connectInvite).toHaveBeenCalledExactlyOnceWith(remote.invite);
      expect(lan.client.connect).toHaveBeenCalledOnce();
      expect(remote.client.reconnect).not.toHaveBeenCalled();
    }finally{direct.close();start.mockRestore();ready.mockRestore();}
  });
});
describe('native durable rooms',()=>{
 it('shares the completed recovery with concurrent manual lookup and join',async()=>{
   const first=peer(81,'saved'),replacement=peer(82,'saved'),local=fake('local');
   first.emit({joinedRoomIds:[first.id]});
   const discovery=gate<typeof replacement.result>(),join=gate<void>(),joining=gate<void>();
   const resume=vi.fn().mockResolvedValueOnce(first.result).mockImplementation(()=>discovery.promise);
   const create=vi.fn((c:PilotConfig)=>c===config?local.client:c===first.result.config?first.client:replacement.client);
   const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(),listSavedRooms:vi.fn(async()=>[first.record]),resumeSavedRoom:resume};
   const direct=new DirectClient(config,{bridge,createClient:create});
   vi.mocked(replacement.client.request).mockImplementation(async op=>{
     if(op==='join'){joining.resolve();await join.promise;replacement.emit({joinedRoomIds:[first.id]});}
     return replacement.record;
   });
   try{
     await direct.connect();await direct.request('join',{code:first.record.code});
     first.emit({status:'reconnecting',joinedRoomIds:[]});
     const completed=vi.fn();
     const manual=Promise.allSettled(['lookup','join'].map(op=>direct.request(op,{code:first.record.code}).then(completed)));
     discovery.resolve(replacement.result);await joining.promise;await new Promise(resolve=>setTimeout(resolve,0));
     const early=completed.mock.calls.length;
     join.resolve();const results=await manual;
     expect(early).toBe(0);expect(results.every(r=>r.status==='fulfilled')).toBe(true);
     expect(resume).toHaveBeenCalledTimes(2);expect(create).toHaveBeenCalledTimes(3);
     expect(replacement.client.connect).toHaveBeenCalledOnce();
     expect(vi.mocked(replacement.client.request).mock.calls.filter(([op])=>op==='join')).toHaveLength(1);
     expect(replacement.client.close).not.toHaveBeenCalled();expect(direct.getSnapshot().joinedRoomIds).toContain(first.id);
   }finally{join.resolve();direct.close();}
 });
 it('keeps a frozen room retryable after the replacement join fails',async()=>{
   const first=peer(83,'saved'),failed=peer(84,'saved'),retry=peer(85,'saved'),local=fake('local');
   first.emit({joinedRoomIds:[first.id]});retry.emit({joinedRoomIds:[first.id]});
   vi.mocked(failed.client.request).mockImplementation(async op=>{if(op==='join')throw Error('Falha no reingresso');return failed.record;});
   const resume=vi.fn().mockResolvedValueOnce(first.result).mockResolvedValueOnce(failed.result).mockResolvedValueOnce(retry.result);
   const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(),listSavedRooms:vi.fn(async()=>[first.record]),resumeSavedRoom:resume};
   const direct=new DirectClient(config,{bridge,createClient:c=>[first,failed,retry].find(p=>p.result.config===c)?.client??local.client});
   try{
     await direct.connect();await direct.request('join',{code:first.record.code});first.emit({status:'error',joinedRoomIds:[]});
     await direct.recoverRoom(first.id);
     expect(direct.getSnapshot().rooms.find(r=>r.id===first.id)?.connectionError).toContain('Falha no reingresso');
     expect(failed.client.close).toHaveBeenCalledOnce();expect(direct.getSnapshot().joinedRoomIds).toContain(first.id);
     await direct.recoverRoom(first.id);expect(resume).toHaveBeenCalledTimes(3);
     expect(direct.getSnapshot().rooms.find(r=>r.id===first.id)?.selfId).toBe(retry.client.identity.id);
   }finally{direct.close();}
 });
 it('shows an offline saved room and resumes an owner card by ID when its visible code differs',async()=>{
   const local=fake('owner'),remote=peer(70,'saved-room'),record=room('saved-room','owner');
   local.emit({rooms:[record]});remote.emit({rooms:[record],joinedRoomIds:[record.id]});
   const saved={...record,code:remote.invite,selfId:'owner',members:[]};
   const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(),listSavedRooms:vi.fn(async()=>[saved]),resumeSavedRoom:vi.fn(async()=>({...remote.result,resumeProof:'a'.repeat(43)}))};
   const d=new DirectClient(config,{bridge,createClient:c=>c.profileScope?remote.client:local.client});
   try{await d.connect();await d.request('join',{code:record.code});expect(bridge.resumeSavedRoom).toHaveBeenCalledWith(record.id);expect(d.getSnapshot().joinedRoomIds).toContain(record.id);}finally{d.close();}
 });
 it('keeps an entry during asynchronous recovery and adopts the replacement coordinator',async()=>{
   const local=fake('local'),first=peer(71,'saved-room'),second=peer(72,'saved-room'),pending=gate<typeof second.result>();let resumes=0;
   first.emit({joinedRoomIds:[first.id]});second.emit({joinedRoomIds:[second.id]});
   const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(),listSavedRooms:vi.fn(async()=>[{...first.record,code:first.invite,members:[]}]),resumeSavedRoom:vi.fn(async()=>++resumes===1?first.result:pending.promise)};
   const d=new DirectClient(config,{bridge,createClient:c=>c===first.result.config?first.client:c===second.result.config?second.client:local.client});
   try{await d.connect();await d.request('join',{code:first.invite});first.emit({status:'error',joinedRoomIds:[]});
     expect(first.client.close).not.toHaveBeenCalled();pending.resolve(second.result);await vi.waitFor(()=>expect(d.getSnapshot().rooms.find(r=>r.id===first.id)?.selfId).toBe(second.client.identity.id));
     expect(d.getSnapshot().joinedRoomIds).toContain(first.id);
   }finally{d.close();}
 });
});
describe('direct room admission',()=>{
  it('commits only one host when concurrent invitations claim the same room',async()=>{
    const one=peer(1,'shared'),two=peer(2,'shared');
    const {direct,bridge}=setup([one,two]);
    try {
      const results=await Promise.allSettled([one,two].map(p=>direct.request('lookup',{code:p.invite})));
      expect(results.map(r=>r.status).sort()).toEqual(['fulfilled','rejected']);
      const [winner,loser]=results[0]!.status==='fulfilled'?[one,two]:[two,one];
      const signal={roomId:'shared',from:'peer',kind:'offer',payload:{}} as Signal;
      const receive=vi.fn();direct.onSignal(receive);
      loser.signal(signal);expect(receive).not.toHaveBeenCalled();
      winner.signal(signal);expect(receive).toHaveBeenCalledOnce();
      expect(bridge.disconnectInvite).not.toHaveBeenCalledWith(winner.result.config.accessKey);
      await direct.request('sharing',{roomId:'shared'});
      expect(winner.client.request).toHaveBeenLastCalledWith('sharing',{roomId:'shared'});
    } finally {direct.close();}
  });
  it('rejects a late remote reply after local ownership changes and suppresses its signals',async()=>{
    const p=peer(1),{direct,local}=setup([p]);
    try {
      await direct.request('lookup',{code:p.invite});
      const reply=gate<unknown>(),started=gate<void>();
      vi.mocked(p.client.request).mockImplementationOnce(()=>{started.resolve();return reply.promise;});
      const joining=direct.request('join',{code:p.invite});
      await started.promise;
      local.emit({rooms:[room(p.id,'local')],joinedRoomIds:[p.id]});
      const receive=vi.fn();direct.onSignal(receive);
      p.signal({roomId:p.id,from:'peer',kind:'offer',payload:{}} as Signal);
      reply.resolve(p.record);
      const result=await Promise.allSettled([joining]);
      expect([receive.mock.calls.length,result[0].status]).toEqual([0,'rejected']);
      await direct.request('sharing',{roomId:p.id});
      expect(local.client.request).toHaveBeenLastCalledWith('sharing',{roomId:p.id});
    } finally {direct.close();}
  });
  it.each(['create','join'])('activates %s when membership arrives after the reply',async op=>{
    const p=peer(1),{direct,local}=setup([p]);
    try {
      vi.mocked(local.client.request).mockResolvedValue(p.record);
      const result=await direct.request(op,{code:p.invite});
      expect(direct.readRoom(result).id).toBe(p.id);
      expect(direct.getSnapshot().activeRoomId).toBe('local');
      if(op==='create')local.emit({rooms:[room('local','local'),p.record],joinedRoomIds:['local',p.id]});
      else p.emit({joinedRoomIds:[p.id]});
      expect(direct.getSnapshot().activeRoomId).toBe(p.id);
    } finally {direct.close();}
  });
  it.each(['focus','leave'])('%s cancels pending join focus before its snapshot',async op=>{
    const p=peer(1),{direct}=setup([p]);
    try {
      await direct.request('join',{code:p.invite});
      if(op==='focus')await direct.focusRoom('local');
      else await direct.request('leave',{roomId:p.id});
      p.emit({joinedRoomIds:[p.id]});
      expect(direct.getSnapshot().activeRoomId).toBe('local');
    } finally {direct.close();}
  });
  it('reclaims previews at capacity while preserving joined rooms and reopening a dormant invitation',async()=>{
    const peers=Array.from({length:9},(_,i)=>peer(i+1));
    const {direct,bridge}=setup(peers);
    try {
      const joined=peers[0]!,preview=peers[1]!;
      joined.emit({joinedRoomIds:[joined.id]});
      await direct.request('join',{code:joined.invite});
      for(const p of peers.slice(1))await direct.request('lookup',{code:p.invite});
      expect(bridge.disconnectInvite).toHaveBeenCalledWith(preview.result.config.accessKey);
      expect(bridge.disconnectInvite).not.toHaveBeenCalledWith(joined.result.config.accessKey);
      expect(direct.getSnapshot().rooms.find(r=>r.id===preview.id)?.code).toBe(preview.invite);
      await direct.request('join',{code:preview.invite});
      expect(bridge.connectInvite.mock.calls.filter(([text])=>text===preview.invite)).toHaveLength(2);
      expect(direct.getSnapshot().joinedRoomIds).toContain(joined.id);
    } finally {direct.close();}
  });
  it('restores the latest eight and preserves offline invitations on a partial restore and a new lookup',async()=>{
    const peers=Array.from({length:11},(_,i)=>peer(i+1));
    const history=peers.slice(0,10).map(p=>p.invite);
    const restored=peers[2]!,newest=peers[10]!;
    const {direct,bridge,stored}=setup([restored,newest],history);
    try {
      await direct.connect();
      await vi.waitFor(()=>expect(bridge.connectInvite).toHaveBeenCalledTimes(8));
      expect(bridge.connectInvite.mock.calls.map(([text])=>text)).toEqual(history.slice(-8).reverse());
      await direct.request('lookup',{code:newest.invite});
      expect(stored()).toEqual([...history,newest.invite]);
      await direct.request('lookup',{code:restored.invite});
      expect(stored().at(-1)).toBe(restored.invite);
    } finally {direct.close();}
  });
  it('preserves invitations and stops restoring after closure',async()=>{
    const last=peer(3),peers=[peer(1),peer(2),last],history=peers.map(p=>p.invite);
    const {direct,bridge,stored}=setup(peers,history);
    const delayed=gate<typeof peers[number]['result']>();
    bridge.connectInvite.mockImplementationOnce(()=>delayed.promise);
    await direct.connect();
    await vi.waitFor(()=>expect(bridge.connectInvite).toHaveBeenCalledTimes(1));
    direct.close();delayed.resolve(last.result);
    await vi.waitFor(()=>expect(bridge.disconnectInvite).toHaveBeenCalledWith(last.result.config.accessKey));
    expect(stored()).toEqual(history);
    expect(bridge.connectInvite).toHaveBeenCalledTimes(1);
  });
  it('reuses the same native grant for overlapping invite aliases without disconnecting its session',async()=>{
    const p=peer(1),alias=p.invite+'alt',{direct,bridge}=setup([p]);
    bridge.connectInvite.mockImplementation(async invitation=>({...p.result,invitation}));
    try {
      const result=await Promise.all([p.invite,alias].map(code=>direct.request('lookup',{code})));
      expect(result).toHaveLength(2);
      expect(p.client.connect).toHaveBeenCalledTimes(1);
      expect(bridge.disconnectInvite).not.toHaveBeenCalled();
    } finally {direct.close();}
    expect(bridge.disconnectInvite).toHaveBeenCalledTimes(1);
  });
  it('keeps successful joins reserved before membership snapshots, even during simultaneous admissions',async()=>{
    const peers=Array.from({length:10},(_,i)=>peer(i+1));
    const {direct,bridge}=setup(peers);
    try {
      for(const p of peers.slice(0,7))await direct.request('join',{code:p.invite});
      const results=await Promise.allSettled(peers.slice(7).map(p=>direct.request('join',{code:p.invite})));
      expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
      for(const p of peers.slice(0,7))expect(bridge.disconnectInvite).not.toHaveBeenCalledWith(p.result.config.accessKey);
    } finally {direct.close();}
  });
  it('rejects a local collision discovered during the remote lookup before attaching a client',async()=>{
    const p=peer(1),{direct,local,bridge}=setup([p]);
    const delayed=gate<unknown>(),started=gate<void>();
    vi.mocked(p.client.request).mockImplementationOnce(()=>{started.resolve();return delayed.promise;});
    try {
      const lookup=direct.request('lookup',{code:p.invite});
      await started.promise;
      local.emit({rooms:[room(p.id,'local')],joinedRoomIds:[p.id]});
      delayed.resolve(p.record);
      await expect(lookup).rejects.toThrow();
      expect(bridge.disconnectInvite).toHaveBeenCalledWith(p.result.config.accessKey);
      expect(direct.getSnapshot().rooms.find(r=>r.id===p.id)?.ownerId).toBe('local');
    } finally {direct.close();}
  });
});
