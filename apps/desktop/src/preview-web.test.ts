import { createRequire } from "node:module";
import { mkdtemp, mkdir, writeFile, rm, readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { tmpdir } from "node:os";
import path from "node:path";
import { request } from "node:http";
import { describe, expect, it, vi } from "vitest";
const { startPreviewWeb } = createRequire(import.meta.url)("../preview-web.cjs");
const { readPilotConfig, registerPilotConfig, readStartupPilotConfig } = createRequire(import.meta.url)("../preview-config.cjs");
const { registerDirectIPC } = createRequire(import.meta.url)("../preview-direct-ipc.cjs");
describe("portable desktop boundaries", () => {
  it('keeps image source IPC on the exact owner frame with bounded payloads',async()=>{
    const handlers=new Map<string,Function>(),frame={url:'http://127.0.0.1:1472/preview.html'},contents={mainFrame:frame};
    const runtime={readImageSource:vi.fn(()=>null),saveImageSource:vi.fn(()=>undefined)};
    registerDirectIPC({handle:(name:string,handler:Function)=>handlers.set(name,handler)},()=>({isDestroyed:()=>false,webContents:contents}),()=>frame.url,runtime);
    const read=handlers.get('oleaf:direct:image-source-read')!,write=handlers.get('oleaf:direct:image-source-write')!;
    const payload={crop:'image crop',source:'image source',framing:{x:0.5,y:0.5,zoom:1}};
    for(const event of [{sender:contents,senderFrame:{url:frame.url}},{sender:{mainFrame:frame},senderFrame:frame}]){
      await expect(read(event,payload.crop)).rejects.toThrow('autorizada');await expect(write(event,payload)).rejects.toThrow('autorizada');
    }
    const event={sender:contents,senderFrame:frame};
    frame.url='http://127.0.0.1:1472/other.html';
    // getPageUrl must remain the trusted URL rather than mirroring a navigation.
    const handlersFixed=new Map<string,Function>();
    registerDirectIPC({handle:(name:string,handler:Function)=>handlersFixed.set(name,handler)},()=>({isDestroyed:()=>false,webContents:contents}),()=> 'http://127.0.0.1:1472/preview.html',runtime);
    await expect(handlersFixed.get('oleaf:direct:image-source-read')!(event,payload.crop)).rejects.toThrow('autorizada');
    frame.url='http://127.0.0.1:1472/preview.html';
    await expect(read(event,'x'.repeat(77001))).rejects.toThrow('inválid');
    await expect(write(event,{...payload,extra:'x'.repeat(640*1024)})).rejects.toThrow('inválid');
    await expect(write(event,{...payload,extra:'é'.repeat(330*1024)})).rejects.toThrow('inválid');
    expect(runtime.readImageSource).not.toHaveBeenCalled();expect(runtime.saveImageSource).not.toHaveBeenCalled();
    await read(event,payload.crop);await write(event,payload);
    expect(runtime.readImageSource).toHaveBeenCalledWith(payload.crop);expect(runtime.saveImageSource).toHaveBeenCalledWith(payload);
  });
  it('exposes image source methods only on the main app preload bridge',async()=>{
    const source=await readFile(new URL('../preview-preload.cjs',import.meta.url),'utf8');
    for(const mainFrame of [true,false]){
      const exposed=new Map<string,Record<string,Function>>(),invoke=vi.fn();
      runInNewContext(source,{URL,location:{href:'http://127.0.0.1:1472/preview.html'},process:{isMainFrame:mainFrame,platform:'win32'},require:()=>({contextBridge:{exposeInMainWorld:(name:string,api:Record<string,Function>)=>exposed.set(name,api)},ipcRenderer:{invoke}})});
      if(!mainFrame){expect(exposed.has('oleafDirect')).toBe(false);continue;}
      const payload={crop:'crop',source:'source',framing:{x:0.5,y:0.5,zoom:1}},bridge=exposed.get('oleafDirect')!;
      await bridge.readImageSource!(payload.crop);await bridge.saveImageSource!(payload);
      expect(invoke.mock.calls).toEqual([['oleaf:direct:image-source-read','crop'],['oleaf:direct:image-source-write',payload]]);
    }
  });
  it('restricts offline room edits to the exact owner frame and bounded input',async()=>{
    const handlers=new Map<string,Function>(),frame={url:'http://127.0.0.1:1472/preview.html'},contents={mainFrame:frame};
    const runtime={updateSavedRoom:vi.fn(()=>({id:'room',name:'Salva'}))};
    registerDirectIPC({handle:(name:string,handler:Function)=>handlers.set(name,handler)},()=>({isDestroyed:()=>false,webContents:contents}),()=>frame.url,runtime);
    const update=handlers.get('oleaf:direct:update-saved')!;
    await expect(update({sender:contents,senderFrame:{url:frame.url}},{roomId:'room'})).rejects.toThrow('autorizada');
    await expect(update({sender:contents,senderFrame:frame},{roomId:'room',input:{name:'x'.repeat(128*1024)}})).rejects.toThrow('inválida');
    expect(runtime.updateSavedRoom).not.toHaveBeenCalled();
    expect(await update({sender:contents,senderFrame:frame},{roomId:'room',input:{name:'Salva'}})).toEqual({id:'room',name:'Salva'});
  });
  it('keeps native Internet transport capabilities on the exact trusted main frame',async()=>{
    const handlers=new Map<string,Function>(),frame={url:'http://127.0.0.1:1472/preview.html'},contents={mainFrame:frame};
    const runtime={internetInfo:vi.fn(()=>({key:'private native capability'})),connectInternet:vi.fn(()=>({roomId:'room'}))};
    registerDirectIPC({handle:(name:string,handler:Function)=>handlers.set(name,handler)},()=>({isDestroyed:()=>false,webContents:contents}),()=>frame.url,runtime);
    const info=handlers.get('oleaf:direct:internet-info')!,connect=handlers.get('oleaf:direct:internet-connect')!;
    await expect(info({sender:contents,senderFrame:{url:frame.url}})).rejects.toThrow('autorizada');
    expect(runtime.internetInfo).not.toHaveBeenCalled();
    expect(await info({sender:contents,senderFrame:frame})).toEqual({key:'private native capability'});
    await expect(connect({sender:contents,senderFrame:frame},{code:'x'.repeat(4096)})).rejects.toThrow('inválido');
    expect(runtime.connectInternet).not.toHaveBeenCalled();
  });
  it("loads a signaling fixture only when explicitly selected for a headless test", async () => {
    const root=await mkdtemp(path.join(tmpdir(),'oleaf-startup-config-'));
    try {
      const fixture=path.join(root,'fixture.json');
      const config={signalUrl:'ws://127.0.0.1:12345/signal',accessKey:'a'.repeat(48),profileScope:'old-pilot-profile',localOnly:true};
      await writeFile(fixture,JSON.stringify(config));
      expect(readStartupPilotConfig({env:{OLEAF_TEST_CONFIG:fixture}})).toBeNull();
      expect(readStartupPilotConfig({env:{OLEAF_TEST_HEADLESS:'1'}})).toBeNull();
      expect(readStartupPilotConfig({env:{OLEAF_TEST_HEADLESS:'1',OLEAF_TEST_CONFIG:fixture}})).toEqual(config);
    } finally { await rm(root,{recursive:true,force:true}); }
  });
  it("serves only built assets on loopback with CSP bound to the configured endpoint", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "vila-web-")); await mkdir(path.join(root, "assets"));
    await writeFile(path.join(root, "preview.html"), '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; connect-src \'self\' ws://127.0.0.1:1470; worker-src \'self\'">');
    await writeFile(path.join(root, "private.json"), "secret"); await writeFile(path.join(root, "assets", "client.js"), "console.log('app')");
    const botanicalBytes = Buffer.from('RIFF\u0004\u0000\u0000\u0000WEBP', 'binary');
    await writeFile(path.join(root, "assets", "botanical.webp"), botanicalBytes);
    const web = await startPreviewWeb({ root, signalUrl: "wss://example.com/signal", port: 0 });
    try {
      const page = await fetch(web.url); expect(page.status).toBe(200); const html = await page.text();
      expect(html).toContain("wss://example.com"); expect(html).not.toContain("1470");
      expect((await fetch(new URL("/private.json", web.url))).status).toBe(404);
      expect((await fetch(new URL("/assets/client.js", web.url))).headers.get("content-type")).toContain("javascript");
      const botanical = await fetch(new URL('/assets/botanical.webp', web.url));
      expect(botanical.status).toBe(200);
      expect(botanical.headers.get('content-type')).toBe('image/webp');
      expect(botanical.headers.get('x-content-type-options')).toBe('nosniff');
      expect(Buffer.from(await botanical.arrayBuffer())).toEqual(botanicalBytes);
      expect((await fetch(web.url, { method: "POST" })).status).toBe(405);
      const status = await new Promise<number>(resolve => { const req = request(web.url, { headers: { Host: "example.com" } }, response => { response.resume(); resolve(response.statusCode!); }); req.end(); });
      expect(status).toBe(403);
    } finally { await web.close(); await rm(root, { recursive: true, force: true }); }
  });
  it("validates configuration and only gives it to the exact owner main frame", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "vila-config-")), file = path.join(root, "pilot.json");
    try {
      expect(readPilotConfig(file)).toBeNull();
      await writeFile(file, JSON.stringify({ signalUrl: "ws://example.com/signal", accessKey: "a".repeat(48) }));
      expect(() => readPilotConfig(file)).toThrow("segura");
      await writeFile(file, JSON.stringify({ signalUrl: "wss://example.com/signal", accessKey: "a".repeat(48) }));
      const config = readPilotConfig(file), ipc = { handle: vi.fn() }, frame = { url: "http://127.0.0.1:1472/preview.html" }, contents = { mainFrame: null as unknown }; contents.mainFrame = frame;
      registerPilotConfig(ipc, () => ({ isDestroyed: () => false, webContents: contents }), () => frame.url, config);
      const handle = ipc.handle.mock.calls[0]![1];
      expect(handle({ sender: contents, senderFrame: frame })).toEqual(config);
      expect(() => handle({ sender: contents, senderFrame: { url: frame.url } })).toThrow("autorizada");
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});
