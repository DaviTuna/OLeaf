import {describe,it,expect} from 'vitest';
import {readSuccession,successor} from './succession';
import {checkpoint} from './succession-fixture';

describe('room succession checkpoint',()=>{
 it('accepts a bounded designated successor and retains the original media identity',()=>{const s=readSuccession(checkpoint());expect(s?.members[0]?.connectionId).toBe('epoch');expect(successor(s!)?.peerId).toBe('next');});
 it('rejects foreign members, duplicate proofs, expired grants and mismatched room identity',()=>{
  expect(readSuccession({...checkpoint(),candidates:[{peerId:'stranger',invitation:'OLEAF1.test'}]})).toBeNull();
  const s=checkpoint();expect(readSuccession({...s,members:[...s.members,{...s.members[0],identity:{...s.members[0]!.identity,id:'other'}}]})).toBeNull();
  expect(readSuccession({...s,grant:{...s.grant,expiresAt:0}})).toBeNull();
  expect(readSuccession({...s,roomId:'foreign'})).toBeNull();
 });
 it('does not elect itself from an incomplete list before the coordinator designates a successor',()=>{const s=checkpoint();delete (s as Partial<typeof s>).successorId;expect(successor(readSuccession(s)!)).toBeUndefined();});
});
