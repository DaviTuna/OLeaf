import { createRequire } from "node:module";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { request } from "node:http";
import { describe, expect, it, vi } from "vitest";
const { startPreviewWeb } = createRequire(import.meta.url)("../preview-web.cjs");
const { readPilotConfig, registerPilotConfig, readStartupPilotConfig } = createRequire(import.meta.url)("../preview-config.cjs");
const { registerDirectIPC } = createRequire(import.meta.url)("../preview-direct-ipc.cjs");
describe("portable desktop boundaries", () => {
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
    const web = await startPreviewWeb({ root, signalUrl: "wss://example.com/signal", port: 0 });
    try {
      const page = await fetch(web.url); expect(page.status).toBe(200); const html = await page.text();
      expect(html).toContain("wss://example.com"); expect(html).not.toContain("1470");
      expect((await fetch(new URL("/private.json", web.url))).status).toBe(404);
      expect((await fetch(new URL("/assets/client.js", web.url))).headers.get("content-type")).toContain("javascript");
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
