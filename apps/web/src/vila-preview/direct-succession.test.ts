import {describe,it,expect,vi} from 'vitest';
import {DirectClient} from './direct-client';
import type {PilotClientPort,PilotConfig,PilotSnapshot} from './pilot-client';
import type {SuccessionState} from './succession';
import {RoomError} from './rooms';
const localConfig={direct:true,signalUrl:'ws://127.0.0.1:1/signal',accessKey:'l'.repeat(32),profileScope:'oleaf.direct.local'};
const route=(fp:string)=>({...localConfig,profileScope:'oleaf.direct.'+fp.repeat(64)+'.room.grant',accessKey:fp.repeat(32)});
const person=(id:string)=>({id,name:id,initials:'AM',color:'gold',connectionId:id+'-epoch',sharing:true,streamId:id+'-video'});
const room={id:'room',code:'ABCDEFGH',ownerId:'host',name:'Sala teste',description:'',kind:'screen' as const,capacity:6,createdAt:1,updatedAt:1,members:[person('host'),person('self'),person('next')]};
function fake(config:PilotConfig,id:string,rooms:typeof room[]=[],joined:string[]=[]){
 let s:PilotSnapshot={rooms,joinedRoomIds:joined,status:'connected',activeRoomId:joined[0]??null,revision:1,error:'',iceServers:[],name:id};
 const changes=new Set<()=>void>(),plans=new Set<(s:SuccessionState)=>void>();
 const client={config,identity:{id,name:id,initials:'AM',color:'gold'},supportsRoomVisuals:true,getSnapshot:()=>s,subscribe:(f:()=>void)=>{changes.add(f);return()=>changes.delete(f);},onSignal:()=>()=>{},onSuccession:(f:(s:SuccessionState)=>void)=>{plans.add(f);return()=>plans.delete(f);},getSessionProof:vi.fn(()=> 'p'.repeat(43)),resumeSession:vi.fn(),readRoom:(r:unknown)=>r,connect:vi.fn(async()=>{}),request:vi.fn(async(op:string)=>op==='list'?s.rooms:op==='join'||op==='lookup'?s.rooms[0]:null),setName:vi.fn(),setAvatar:vi.fn(),retryRoomAssets:vi.fn(),focusRoom:vi.fn(),reconnect:vi.fn(),close:vi.fn()} as unknown as PilotClientPort;
 return {client,emit:(v:Partial<PilotSnapshot>)=>{s={...s,...v};changes.forEach(f=>f());},plan:(s:SuccessionState)=>plans.forEach(f=>f(s))};
}
describe('coordinator handover keeps the room attached',()=>{
 it('activates its elected standby after an authenticated self redirect when the final broadcast was missed',async()=>{
  const expiresAt=Date.now()+86400000,invite=(fp:string)=>'OLEAF1.'+btoa(JSON.stringify({v:1,roomId:'room',code:'ABCDEFGH',token:'t'.repeat(43),fingerprint:fp.repeat(64),endpoints:[{host:'127.0.0.1',port:4321}],expiresAt})),original=invite('a'),candidate=invite('b');
  const local=fake(localConfig,'local'),old=fake(route('a'),'self',[room],['room']),primary=fake(route('a'),'self',[room],[]),next=fake(route('b'),'self',[room],['room']);let count=0;
  vi.mocked(primary.client.request).mockRejectedValue(new RoomError('ROOM_MOVED','Sala transferida.',candidate));
  const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(async(text:string)=>({config:text===candidate?route('b'):route('a'),roomId:'room',code:'ABCDEFGH',invitation:text})),disconnectInvite:vi.fn(async()=>{}),prepareSuccession:vi.fn(async()=>({roomId:'room',peerId:'self',stateId:'s'.repeat(64),invitation:candidate})),activateSuccession:vi.fn(async()=>({roomId:'room',peerId:'self',invitation:candidate})),releaseSuccession:vi.fn(async()=>{})};
  const d=new DirectClient(localConfig,{bridge,createClient:c=>c.profileScope===localConfig.profileScope?local.client:c.profileScope===route('b').profileScope?next.client:++count===1?old.client:primary.client});await d.connect();await d.request('join',{code:original});
  old.plan({v:1,roomId:'room',term:0,revision:1,coordinatorId:'host',ownerTokenHash:'e'.repeat(64),stateId:'s'.repeat(64),room,grant:{roomId:'room',code:'ABCDEFGH',token:'t'.repeat(43),expiresAt},members:room.members.map(p=>({identity:p,connectionId:p.connectionId,media:{},tokenHash:'e'.repeat(64)})),candidates:[{peerId:'self',invitation:candidate}],successorId:'self'});
  old.emit({status:'reconnecting',joinedRoomIds:[],rooms:[{...room,members:[]}]});await vi.waitFor(()=>expect(next.client.resumeSession).toHaveBeenCalled());
  expect(bridge.activateSuccession).toHaveBeenCalledOnce();d.close();
 });
 it('resumes the creator on the endorsed coordinator after an app restart without replacing other local rooms',async()=>{
  const values=new Map<string,string>(),storage={getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>{values.set(k,v);}},expiresAt=Date.now()+86400000;
  const invitation='OLEAF1.'+btoa(JSON.stringify({v:1,roomId:'room',code:'ABCDEFGH',token:'t'.repeat(43),fingerprint:'b'.repeat(64),endpoints:[{host:'127.0.0.1',port:4321}],expiresAt}));
  const owner=fake(localConfig,'host',[room],['room']),bridge={makeInvite:vi.fn(),connectInvite:vi.fn(async()=>({config:route('b'),roomId:'room',code:'ABCDEFGH',invitation})),disconnectInvite:vi.fn(async()=>{})};
  const first=new DirectClient(localConfig,{bridge,storage,createClient:()=>owner.client});await first.connect();
  owner.plan({v:1,roomId:'room',term:0,revision:1,coordinatorId:'host',ownerTokenHash:'e'.repeat(64),stateId:'s'.repeat(64),room,grant:{roomId:'room',code:'ABCDEFGH',token:'t'.repeat(43),expiresAt},members:room.members.map(p=>({identity:p,connectionId:p.connectionId,media:{},tokenHash:'e'.repeat(64)})),candidates:[{peerId:'next',invitation}],successorId:'next'});first.close();
  const sibling={...room,id:'sibling',code:'ABCDJKLM'},local=fake(localConfig,'host',[room,sibling],[]),remote=fake(route('b'),'host',[room],['room']);
  const restored=new DirectClient(localConfig,{bridge,storage,createClient:c=>c.profileScope===localConfig.profileScope?local.client:remote.client});await restored.connect();await restored.request('join',{code:invitation});
  expect(remote.client.resumeSession).toHaveBeenCalledWith('p'.repeat(43));expect(restored.getSnapshot().rooms.map(r=>r.id).sort()).toEqual(['room','sibling']);
  await restored.request('sharing',{roomId:'sibling',sharing:false});expect(local.client.request).toHaveBeenLastCalledWith('sharing',{roomId:'sibling',sharing:false});restored.close();
 });
 it('does not promote a standby when the authenticated primary refuses readmission',async()=>{
  const expiresAt=Date.now()+86400000,makeInvite=(fp:string)=>'OLEAF1.'+btoa(JSON.stringify({v:1,roomId:'room',code:'ABCDEFGH',token:'t'.repeat(43),fingerprint:fp.repeat(64),endpoints:[{host:'127.0.0.1',port:4321}],expiresAt}));
  const original=makeInvite('a'),candidate=makeInvite('b');
  const local=fake(localConfig,'local'),old=fake(route('a'),'self',[room],['room']),primary=fake(route('a'),'self',[room],[]);let count=0;
  vi.mocked(primary.client.request).mockRejectedValue(new RoomError('ROOM_FULL','Sala cheia.'));
  const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(async(text:string)=>({config:route('a'),roomId:'room',code:'ABCDEFGH',invitation:text})),disconnectInvite:vi.fn(async()=>{}),prepareSuccession:vi.fn(async()=>({roomId:'room',peerId:'self',stateId:'s'.repeat(64),invitation:candidate})),activateSuccession:vi.fn(),releaseSuccession:vi.fn(async()=>{})};
  const d=new DirectClient(localConfig,{bridge,createClient:c=>c.profileScope===localConfig.profileScope?local.client:++count===1?old.client:primary.client});await d.connect();await d.request('join',{code:original});
  old.plan({v:1,roomId:'room',term:0,revision:1,coordinatorId:'host',ownerTokenHash:'e'.repeat(64),stateId:'s'.repeat(64),room,grant:{roomId:'room',code:'ABCDEFGH',token:'t'.repeat(43),expiresAt},members:room.members.map(p=>({identity:p,connectionId:p.connectionId,media:{sharing:true,streamId:p.streamId},tokenHash:'e'.repeat(64)})),candidates:[{peerId:'self',invitation:candidate}],successorId:'self'});
  old.emit({status:'reconnecting',joinedRoomIds:[],rooms:[{...room,members:[]}]});
  await vi.waitFor(()=>expect(d.getSnapshot().rooms.find(r=>r.id==='room')?.connectionError).toContain('Sala cheia'));
  expect(bridge.activateSuccession).not.toHaveBeenCalled();d.close();
 });
 it('retains room membership and media epochs while connecting to the endorsed successor',async()=>{
  const local=fake(localConfig,'local'),old=fake(route('a'),'self',[room],['room']),next=fake(route('b'),'self',[{...room,members:room.members.filter(p=>p.id!=='host')}],[]);
  vi.mocked(next.client.request).mockImplementation(async(op:string)=>{if(op==='join')setTimeout(()=>next.emit({joinedRoomIds:['room'],activeRoomId:'room'}),20);return next.client.getSnapshot().rooms[0];});
  const expiresAt=Date.now()+86400000,invite='OLEAF1.'+btoa(JSON.stringify({v:1,roomId:'room',code:'ABCDEFGH',token:'t'.repeat(43),fingerprint:'b'.repeat(64),endpoints:[{host:'127.0.0.1',port:4321}],expiresAt}));
  const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(async(text:string)=>({config:text===invite?route('b'):route('a'),roomId:'room',code:'ABCDEFGH',invitation:text})),prepareSuccession:vi.fn(async()=>({roomId:'room',peerId:'self',stateId:'s'.repeat(64),invitation:'OLEAF1.self'})),activateSuccession:vi.fn(),releaseSuccession:vi.fn(async()=>{}),disconnectInvite:vi.fn(async()=>{})};
  const d=new DirectClient(localConfig,{bridge,createClient:c=>c.profileScope===localConfig.profileScope?local.client:c.profileScope===route('a').profileScope?old.client:next.client});await d.connect();await d.request('join',{code:'OLEAF1.original'});
  old.plan({v:1,roomId:'room',term:0,revision:1,coordinatorId:'host',ownerTokenHash:'e'.repeat(64),stateId:'s'.repeat(64),room,grant:{roomId:'room',code:'ABCDEFGH',token:'t'.repeat(43),expiresAt},members:room.members.map(p=>({identity:p,connectionId:p.connectionId,media:{sharing:true,streamId:p.streamId},tokenHash:'e'.repeat(64)})),candidates:[{peerId:'next',invitation:invite}],successorId:'next'});
  await vi.waitFor(()=>expect(bridge.prepareSuccession).toHaveBeenCalled());
  const lost:string[]=[];d.subscribe(()=>{if(!d.getSnapshot().joinedRoomIds.includes('room'))lost.push('detached');});
  old.emit({status:'reconnecting',rooms:[{...room,members:[]}],joinedRoomIds:[]});
  await vi.waitFor(()=>expect(next.client.resumeSession).toHaveBeenCalledWith('p'.repeat(43)));
  await vi.waitFor(()=>expect(d.getSnapshot().rooms.find(r=>r.id==='room')?.members?.map(p=>p.id)).toEqual(['self','next']));
  expect(lost).toEqual([]);expect(d.getSnapshot().rooms[0]?.members?.[1]?.connectionId).toBe('next-epoch');expect(d.getSnapshot().rooms[0]?.selfId).toBe('self');expect(bridge.disconnectInvite).toHaveBeenCalledWith(route('a').accessKey);
  next.emit({terminalRoomClosure:true,status:'error',joinedRoomIds:[]});expect(d.getSnapshot().joinedRoomIds).not.toContain('room');
  const attempts=bridge.connectInvite.mock.calls.length;await d.recoverRoom('room');expect(bridge.connectInvite).toHaveBeenCalledTimes(attempts);expect(bridge.releaseSuccession).toHaveBeenCalled();d.close();
 });
});
