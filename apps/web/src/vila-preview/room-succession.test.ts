import {describe,it,expect,vi} from 'vitest';
import {RoomSuccession} from './room-succession';
import type {PilotClientPort} from './pilot-client';
import type {SuccessionState,SuccessionPreparation} from './succession';
const state=():SuccessionState=>{const grant={roomId:'room',code:'ABCDEFGH',token:'c'.repeat(43),expiresAt:Date.now()+86400000};return ({v:1,roomId:'room',term:0,revision:1,coordinatorId:'host',ownerTokenHash:'a'.repeat(64),stateId:'b'.repeat(64),
 room:{id:'room',code:'ABCDEFGH',ownerId:'host',name:'Sala teste',description:'',kind:'screen',capacity:6,createdAt:1,updatedAt:1},
 grant,
 members:[{identity:{id:'next',name:'Amigo',initials:'AM',color:'gold'},connectionId:'epoch',tokenHash:'d'.repeat(64),media:{sharing:true,streamId:'screen'}}],
 candidates:[{peerId:'next',invitation:'OLEAF1.'+btoa(JSON.stringify({v:1,...grant,fingerprint:'f'.repeat(64),endpoints:[{host:'127.0.0.1',port:4321}]}))}],successorId:'next'});};
function setup(){
 const client={identity:{id:'next'},getSessionProof:vi.fn(()=> 'private-room-proof'),request:vi.fn(async()=>null)} as unknown as PilotClientPort;
 const context={client,room:{...state().room,members:state().members.map(m=>({...m.identity,connectionId:m.connectionId,...m.media}))},joined:true};
  const bridge={makeInvite:vi.fn(),connectInvite:vi.fn(),prepareSuccession:vi.fn(async(_payload:SuccessionPreparation)=>({roomId:'room',peerId:'next',stateId:'b'.repeat(64),invitation:'OLEAF1.local'})),activateSuccession:vi.fn(),releaseSuccession:vi.fn(async()=>{})};
 const recover=vi.fn();
 const manager=new RoomSuccession({bridge,context:()=>context,needsRecovery:recover});return {client,context,bridge,recover,manager};
}
describe('room succession preparation',()=>{
 it('keeps one bounded retry across six failures and cancels pending retries on leave',async()=>{
  vi.useFakeTimers();const f=setup();try{
   const s=state();
   for(let i=0;i<6;i++)f.bridge.prepareSuccession.mockRejectedValueOnce(new Error('Temporary IPC failure'));
   f.manager.observe(f.client,s);await f.manager.settled('room');
   for(const delay of [1000,2000,4000,8000,15000,15000]){
    expect(vi.getTimerCount()).toBe(1);await vi.advanceTimersByTimeAsync(delay);
   }
   expect(f.bridge.prepareSuccession).toHaveBeenCalledTimes(7);expect(vi.getTimerCount()).toBe(0);
   f.bridge.prepareSuccession.mockRejectedValueOnce(new Error('Temporary IPC failure'));
   f.manager.observe(f.client,{...s,stateId:'e'.repeat(64)});await f.manager.settled('room');
   expect(vi.getTimerCount()).toBe(1);f.context.joined=false;f.manager.stop('room');expect(vi.getTimerCount()).toBe(0);
  }finally{f.manager.close();vi.useRealTimers();}
 });
 it('does not migrate a healthy native host merely because its coordinator left the participant list',async()=>{
  const f=setup();try{f.manager.observe(f.client,state());await f.manager.settled('room');expect(f.recover).not.toHaveBeenCalled();}finally{f.manager.close();}
 });
 it('retries transient preparation failure without requiring a different room checkpoint',async()=>{
  vi.useFakeTimers();const f=setup();try{
   f.bridge.prepareSuccession.mockRejectedValueOnce(new Error('Temporary IPC failure'));
   f.manager.observe(f.client,state());await f.manager.settled('room');
   expect(f.client.request).not.toHaveBeenCalledWith('successionReady',expect.anything());
   await vi.advanceTimersByTimeAsync(1100);await f.manager.settled('room');
   expect(f.bridge.prepareSuccession).toHaveBeenCalledTimes(2);
   expect(f.client.request).toHaveBeenCalledWith('successionReady',expect.objectContaining({roomId:'room'}));
  }finally{f.manager.close();vi.useRealTimers();}
 });
 it('prepares the authenticated room once despite candidate-only broadcasts and announces readiness',async()=>{
  const f=setup();f.manager.observe(f.client,state());await f.manager.settled('room');
  expect(f.bridge.prepareSuccession).toHaveBeenCalledOnce();expect(f.client.getSessionProof).toHaveBeenCalledWith('room');
  expect(f.client.request).toHaveBeenCalledWith('successionReady',expect.objectContaining({roomId:'room',stateId:'b'.repeat(64),invitation:'OLEAF1.local'}));
  f.manager.observe(f.client,{...state(),revision:2});await f.manager.settled('room');expect(f.bridge.prepareSuccession).toHaveBeenCalledOnce();
  expect(f.manager.plan('room')?.target.peerId).toBe('next');f.manager.close();
 });
 it('ignores stale and foreign-source checkpoints and does not elect from an incomplete plan',async()=>{
  const f=setup();f.manager.observe({} as PilotClientPort,state());expect(f.manager.plan('room')).toBeUndefined();
  const s=state();delete s.successorId;f.manager.observe(f.client,s);await f.manager.settled('room');expect(f.manager.plan('room')).toBeUndefined();
  f.manager.observe(f.client,{...state(),revision:2});f.manager.observe(f.client,{...s,revision:1});expect(f.manager.plan('room')?.target.peerId).toBe('next');f.manager.close();
 });
 it('does not publish a readiness result after leaving and releases a late standby',async()=>{
  const f=setup();let resolve!:(v:{roomId:string;peerId:string;stateId:string;invitation:string})=>void;
  f.bridge.prepareSuccession.mockImplementation(()=>new Promise(r=>{resolve=r;}));f.manager.observe(f.client,state());
  await Promise.resolve();f.context.joined=false;f.manager.stop('room');resolve({roomId:'room',peerId:'next',stateId:'b'.repeat(64),invitation:'OLEAF1.local'});await f.manager.settled('room');
  expect(f.client.request).not.toHaveBeenCalled();expect(f.bridge.releaseSuccession).toHaveBeenCalled();f.manager.close();
 });
 it('does not wait for optional artwork before preparing continuity',async()=>{
  const f=setup(),s=state();s.room.visual={imageId:'a'.repeat(64)};f.manager.observe(f.client,s);await f.manager.settled('room');
  expect(f.bridge.prepareSuccession).toHaveBeenCalledOnce();expect(f.client.request).not.toHaveBeenCalledWith('roomAsset',expect.anything());f.manager.close();
 });
  it('hydrates a late room image with the same checkpoint and deduplicates subsequent snapshots',async()=>{
   const f=setup(),s=state(),imageId='a'.repeat(64);
   s.room.visual={imageId};Object.assign(f.context.room,{visual:{imageId}});
   f.manager.observe(f.client,s);await f.manager.settled('room');
   expect(f.bridge.prepareSuccession.mock.calls[0]?.[0]?.assets).toEqual({});
   Object.assign(f.context.room,{visual:{imageId,image:'data:image/png;base64,late'}});
   f.manager.refreshAssets();await f.manager.settled('room');
   expect(f.bridge.prepareSuccession).toHaveBeenCalledTimes(2);
   expect(f.bridge.prepareSuccession.mock.calls[1]?.[0]?.assets).toEqual({[imageId]:'data:image/png;base64,late'});
   f.manager.observe(f.client,{...s,revision:3});await f.manager.settled('room');
   expect(f.bridge.prepareSuccession).toHaveBeenCalledTimes(2);f.manager.close();
  });
  it('imports artwork that arrives while the first standby preparation is pending',async()=>{
   const f=setup(),s=state(),imageId='a'.repeat(64);s.room.visual={imageId};
   let finish!:()=>void;const pending=new Promise<void>(resolve=>finish=resolve);
   f.bridge.prepareSuccession.mockImplementationOnce(async()=>{await pending;return {roomId:'room',peerId:'next',stateId:s.stateId,invitation:'OLEAF1.local'};});
   f.manager.observe(f.client,s);
   Object.assign(f.context.room,{visual:{imageId,image:'data:image/png;base64,late'}});finish();
   await f.manager.settled('room');
   expect(f.bridge.prepareSuccession).toHaveBeenCalledTimes(2);f.manager.close();
  });
});

function ownerFixture(){
 const original=state(),room={...original.room},client={identity:{id:'host'},getSessionProof:vi.fn(()=> 'private-room-proof')} as unknown as PilotClientPort;
 let saved:string|null=null;
 const context={client,room,joined:true,invitation:undefined as string|undefined};
 const options={bridge:{makeInvite:vi.fn(),connectInvite:vi.fn()},context:()=>context,needsRecovery:vi.fn(),
  storage:{getItem:()=>saved,setItem:(_key:string,value:string)=>{saved=value;}}};
 const pinB='b'.repeat(64),pinC='c'.repeat(64);
 const invite=(fingerprint:string,changes:Record<string,unknown>={})=>'OLEAF1.'+btoa(JSON.stringify({v:1,...original.grant,fingerprint,endpoints:[{host:'127.0.0.1',port:7300}],...changes})).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
 const candidateB={peerId:'next',invitation:invite(pinB)},candidateC={peerId:'other',invitation:invite(pinC)};
 const checkpoint={...original,candidates:[candidateB,candidateC]};
 return {manager:new RoomSuccession(options),restart:()=>new RoomSuccession(options),saved:()=>saved,client,context,checkpoint,pinB,pinC,invite,candidateB,candidateC};
}

describe('owner proof authority',()=>{
 it('binds live and restored authority to the election, the exact grant and the authenticated pin',()=>{
  const f=ownerFixture();f.manager.observe(f.client,f.checkpoint);
  for(const manager of [f.manager,f.restart()]){
   expect(manager.authorized('room',f.pinB,f.invite(f.pinB,{endpoints:[{host:'192.0.2.1',port:7301}]}))).toBe(true);
   expect(manager.authorized('room',f.pinC,f.candidateC.invitation)).toBe(false);
   for(const edit of [{token:'d'.repeat(43)},{expiresAt:f.checkpoint.grant.expiresAt+1},{code:'CDEFGHJK'},{fingerprint:f.pinC},{roomId:'other'}])
    expect(manager.authorized('room',f.pinB,f.invite(f.pinB,edit))).toBe(false);
   expect(manager.authorized('room',f.pinC,f.candidateB.invitation)).toBe(false);
   expect(manager.proof('room')).toBe('private-room-proof');
   manager.close();
  }
  expect(f.saved()).not.toContain('private-room-proof');
 });
 it('discards a withdrawn election before and after restart',()=>{
  const f=ownerFixture();f.manager.observe(f.client,f.checkpoint);
  f.manager.observe(f.client,{...f.checkpoint,revision:2,candidates:[],successorId:undefined});
  for(const manager of [f.manager,f.restart()]){
   expect(manager.authorized('room',f.pinB,f.candidateB.invitation)).toBe(false);manager.close();
  }
 });
 it('retains the serving coordinator while replacing or withdrawing its successor',()=>{
  const f=ownerFixture();f.manager.observe(f.client,f.checkpoint);
  const retired=f.invite('d'.repeat(64));
  f.context.invitation=f.candidateB.invitation;
  const promoted={...f.checkpoint,term:1,coordinatorId:'next',successorId:'old',candidates:[{peerId:'old',invitation:retired}]};
  f.manager.observe(f.client,promoted);
  f.manager.observe(f.client,{...promoted,revision:2,successorId:'other',candidates:[f.candidateC]});
  const restored=f.restart();
  expect(restored.authorized('room',f.pinB,f.candidateB.invitation)).toBe(true);
  expect(restored.authorized('room',f.pinC,f.candidateC.invitation)).toBe(true);
  expect(restored.authorized('room','d'.repeat(64),retired)).toBe(false);restored.close();
  f.manager.observe(f.client,{...promoted,revision:3,candidates:[],successorId:undefined});
  const emptied=f.restart();
  expect(emptied.authorized('room',f.pinB,f.candidateB.invitation)).toBe(true);
  expect(emptied.authorized('room',f.pinC,f.candidateC.invitation)).toBe(false);
  f.manager.forget('room');expect(f.restart().authorized('room',f.pinB,f.candidateB.invitation)).toBe(false);
  f.manager.close();emptied.close();
 });
 it('rejects a candidate invitation inconsistent with the checkpoint grant and requires the persisted room anchor',()=>{
  const f=ownerFixture(),foreign=f.invite(f.pinB,{token:'e'.repeat(43)});
  f.manager.observe(f.client,{...f.checkpoint,candidates:[{peerId:'next',invitation:foreign}]});
  expect(f.manager.authorized('room',f.pinB,foreign)).toBe(false);
  f.manager.observe(f.client,{...f.checkpoint,revision:2});f.manager.close();
  const restored=f.restart();
  for(const edit of [{id:'other'},{ownerId:'other'},{code:'CDEFGHJK'},{createdAt:2}]){
   Object.assign(f.context.room,f.checkpoint.room,edit);
   expect(restored.authorized('room',f.pinB,f.candidateB.invitation)).toBe(false);
   expect(restored.proof('room')).toBeUndefined();
  }
  restored.close();
 });
 it('persists at most 32 owner rooms and skips observations by other identities',()=>{
  const f=ownerFixture();
  for(let i=0;i<33;i++){
   const roomId='room-'+i,room={...f.checkpoint.room,id:roomId};
   Object.assign(f.context.room,room);
   f.manager.observe(f.client,{...f.checkpoint,roomId,room,grant:{...f.checkpoint.grant,roomId},
    candidates:[{peerId:'next',invitation:f.invite(f.pinB,{roomId})}]});
  }
  const saved=JSON.parse(f.saved()!) as {roomId:string}[];
  expect(saved.map(b=>b.roomId)).toEqual(Array.from({length:32},(_,i)=>'room-'+(i+1)));
  const guest=ownerFixture();
  guest.client.identity.id='guest';guest.manager.observe(guest.client,guest.checkpoint);
  expect(guest.saved()).toBeNull();expect(guest.restart().proof('room')).toBeUndefined();
  f.manager.close();guest.manager.close();
 });
});
