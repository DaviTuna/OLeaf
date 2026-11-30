import {afterEach,describe,expect,it,vi} from 'vitest';
import {copyInvitation} from './copy-invitation';
afterEach(()=>vi.unstubAllGlobals());
describe('room invitation clipboard',()=>{
  it('uses the native writer after asynchronous publication without needing browser focus',async()=>{
    const native=vi.fn().mockResolvedValue(undefined),browser=vi.fn().mockRejectedValue(Error('not focused'));
    vi.stubGlobal('window',{vilaWindow:{copyInvitation:native}});
    vi.stubGlobal('navigator',{clipboard:{writeText:browser}});
    await Promise.resolve();await copyInvitation('ABCDEFGH');
    expect(native).toHaveBeenCalledExactlyOnceWith('ABCDEFGH');expect(browser).not.toHaveBeenCalled();
  });
  it('keeps browser clipboard available in a web preview',async()=>{
    const browser=vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('window',{});vi.stubGlobal('navigator',{clipboard:{writeText:browser}});
    await copyInvitation('ABCDEFGH');expect(browser).toHaveBeenCalledExactlyOnceWith('ABCDEFGH');
  });
  it('reports a failed native copy without displaying success or silently writing something else',async()=>{
    vi.stubGlobal('window',{vilaWindow:{copyInvitation:vi.fn().mockRejectedValue(Error('busy'))}});
    await expect(copyInvitation('ABCDEFGH')).rejects.toThrow('busy');
  });
});
