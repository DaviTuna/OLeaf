import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
const source = readFileSync(new URL("../preview-preload.cjs", import.meta.url), "utf8");
function load(href: string, isMainFrame = true, platform = "win32") {
  const exposed = new Map<string, Record<string, Function>>(), invoke = vi.fn();
  runInNewContext(source, { URL, location: { href }, process: { isMainFrame, platform }, require: () => ({ contextBridge: { exposeInMainWorld: (name: string, api: Record<string, Function>) => exposed.set(name, api) }, ipcRenderer: { invoke } }) });
  return { exposed, invoke };
}
describe("OLeaf preload bridge", () => {
  it('forwards invitation copying through the restricted native bridge',()=>{
    const {exposed,invoke}=load('http://127.0.0.1:1470/preview.html');
    exposed.get('vilaWindow')!.copyInvitation!('ABCDEFGH');
    expect(invoke).toHaveBeenCalledExactlyOnceWith('oleaf:invitation:copy','ABCDEFGH');
  });
  it('provides an argument-free creator link command on the owner page',()=>{
    const {exposed,invoke}=load('http://127.0.0.1:1470/preview.html');
    exposed.get('vilaWindow')!.openCreatorInstagram!();
    expect(invoke).toHaveBeenCalledExactlyOnceWith('oleaf:creator:instagram');
  });
  it("provides the actual desktop platform only on the owner page",()=>{
    expect(load("http://127.0.0.1:1470/preview.html",true,"darwin").exposed.get("vilaWindow")?.platform).toBe("darwin");
    expect(load("http://127.0.0.1:1470/preview.html",true,"win32").exposed.get("vilaWindow")?.platform).toBe("win32");
    expect(load("about:blank",true,"darwin").exposed.has("vilaWindow")).toBe(false);
  });
  it("forwards native audio confirmation with the prepared capture ID", () => {
    const { exposed, invoke } = load("http://127.0.0.1:1470/preview.html");
    exposed.get("vilaCapture")!.commitAudio!("prepared-id");
    expect(invoke).toHaveBeenCalledExactlyOnceWith("vila:audio:commit", "prepared-id");
  });
  it("exposes camera and window APIs on the owner page only", () => {
    const { exposed, invoke } = load("http://127.0.0.1:1470/preview.html");
    exposed.get("vilaCapture")!.authorizeCamera!(); expect(invoke).toHaveBeenLastCalledWith("vila:camera:authorize");
    exposed.get("vilaWindow")!.appearance!("ultra"); expect(invoke).toHaveBeenLastCalledWith("vila:window:appearance", { theme: "ultra" });
    exposed.get("vilaWindow")!.authorizeMini!(); expect(invoke).toHaveBeenLastCalledWith("vila:window:mini:authorize");
    exposed.get("oleafDirect")!.makeInvite!({roomId:'one'});expect(invoke).toHaveBeenLastCalledWith('oleaf:direct:invite',{roomId:'one'});
    exposed.get("oleafDirect")!.connectInvite!('OLEAF1.test');expect(invoke).toHaveBeenLastCalledWith('oleaf:direct:connect','OLEAF1.test');
    exposed.get("oleafDirect")!.disconnectInvite!('local-key');expect(invoke).toHaveBeenLastCalledWith('oleaf:direct:disconnect','local-key');
  });
  it("exposes no privileged bridge in blank children, subframes or other pages", () => {
    for (const page of ["about:blank", "http://127.0.0.1:1470/other.html", "https://outside.test/preview.html"]) expect(load(page).exposed.size).toBe(0);
    expect(load("http://127.0.0.1:1470/preview.html", false).exposed.size).toBe(0);
  });
});
