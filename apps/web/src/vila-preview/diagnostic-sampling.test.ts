import {describe,expect,it,vi} from 'vitest';
import {sampleDiagnostics} from './diagnostic-sampling';
describe('on demand diagnostic interval',()=>{
 it('collects two samples separated by a known interval and stops',async()=>{
  const calls:string[]=[];
  await sampleDiagnostics(async()=>{calls.push('sample');},async ms=>{expect(ms).toBe(1000);calls.push('interval');});
  expect(calls).toEqual(['sample','interval','sample']);
 });
 it('does not replay a failed collection or leave polling',async()=>{
  const refresh=vi.fn().mockRejectedValue(new Error('closed')),pause=vi.fn();
  await expect(sampleDiagnostics(refresh,pause)).rejects.toThrow('closed');
  expect(refresh).toHaveBeenCalledTimes(1);expect(pause).not.toHaveBeenCalled();
 });
 it('does not collect again after the diagnostic panel closes',async()=>{
  let active=true;const refresh=vi.fn().mockResolvedValue(undefined);
  await sampleDiagnostics(refresh,async()=>{active=false;},()=>active);
  expect(refresh).toHaveBeenCalledTimes(1);
 });
});
