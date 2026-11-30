import {it, expect, vi} from 'vitest';
import {LocalRoomService} from './local-room-service';
import {RoomController} from './room-controller';
import {RemoteRoomService} from './remote-room-service';
import type {PilotClientPort} from './pilot-client';

function fixture(){
  const data=new Map<string,string>();let id=0;
  const service=new LocalRoomService({storage:{getItem:key=>data.get(key)??null,setItem:(key,value)=>{data.set(key,value);}},id:()=>String(++id),code:()=>id===1?'ABCDEFGH':'BCDEFGHJ'});
  return {service,controller:new RoomController(service)};
}
const input={name:'Sala nova',kind:'screen' as const,description:'Descrição verdadeira'};
it('creation persists a manageable room without presence, focus, or entry callback',async()=>{
  const {service,controller}=fixture();await controller.load();const enter=vi.fn();
  const room=await controller.create(input,enter);
  expect(controller.getSnapshot()).toMatchObject({activeRoomId:null,joinedRoomIds:[]});
  expect(controller.getSnapshot().rooms[0]).toMatchObject({id:room.id,canManage:true,people:[]});
  expect(enter).not.toHaveBeenCalled();
  expect(await service.list()).toHaveLength(1);
  await controller.join(room.code);
  expect(controller.getSnapshot()).toMatchObject({activeRoomId:room.id,joinedRoomIds:[room.id]});
});
it('creation preserves the currently joined room and selected room',async()=>{
  const {controller}=fixture();await controller.load();const first=await controller.create(input);await controller.join(first.code);
  const next=await controller.create({...input,name:'Segunda sala'});
  expect(controller.getSnapshot()).toMatchObject({activeRoomId:first.id,selectedRoomId:first.id,joinedRoomIds:[first.id]});
  expect(controller.getSnapshot().rooms.find(r=>r.id===next.id)?.people).toEqual([]);
});
it('remote creation explicitly requests no coordinator entry',async()=>{
  const request=vi.fn().mockResolvedValue({id:'created'});
  const client={connect:async()=>{},supportsRoomVisuals:true,request,readRoom:(v:unknown)=>v} as unknown as PilotClientPort;
  await new RemoteRoomService(client).create(input);
  expect(request).toHaveBeenCalledWith('create',{...input,join:false});
});
