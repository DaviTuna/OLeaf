import {createRequire} from 'node:module';import {describe,it,expect,vi} from 'vitest';
const require=createRequire(import.meta.url);const {startLocalPilot}=require('../preview-local-pilot.cjs');
describe('application-owned local pilot',()=>{
 it('does not start a backend for online configuration',async()=>{const create=vi.fn();const config={signalUrl:'wss://example.com/signal',accessKey:'a'.repeat(40)};const result=await startLocalPilot(config,create);expect(create).not.toHaveBeenCalled();expect(result.config).toBe(config);await result.close();});
 it('starts a loopback server in the app process and retains the profile namespace',async()=>{const close=vi.fn().mockResolvedValue(undefined),start=vi.fn().mockResolvedValue({url:'http://127.0.0.1:41234'}),create=vi.fn().mockReturnValue({start,close});const config={signalUrl:'wss://example.com/signal',accessKey:'a'.repeat(40),localOnly:true};const result=await startLocalPilot(config,create);expect(create).toHaveBeenCalledWith(expect.objectContaining({accessKey:config.accessKey,host:'127.0.0.1',port:0}));expect(result.config).toEqual({...config,signalUrl:'ws://127.0.0.1:41234/signal',profileScope:config.signalUrl});await result.close();expect(close).toHaveBeenCalledOnce();});
 it('releases the server if startup fails',async()=>{const close=vi.fn().mockResolvedValue(undefined);await expect(startLocalPilot({localOnly:true},()=>({start:()=>Promise.reject(Error('bind failed')),close}))).rejects.toThrow('bind failed');expect(close).toHaveBeenCalledOnce();});
});

