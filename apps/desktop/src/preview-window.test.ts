import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import path from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it, vi } from "vitest";
const { titleBarAppearance, registerWindowPolicy, previewProfile, validMiniBounds, clampMiniBounds } = createRequire(import.meta.url)("../preview.cjs");
function setup(options: Record<string, unknown> = {}) {
  const pageUrl = "http://127.0.0.1:1470/preview.html", handlers = new Map<string, Function>();
  const contents = Object.assign(new EventEmitter(), { mainFrame: { url: pageUrl }, getURL: () => pageUrl, setWindowOpenHandler: vi.fn() });
  const window = Object.assign(new EventEmitter(), { webContents: contents, isDestroyed: () => false, setTitleBarOverlay: vi.fn(), setBackgroundColor: vi.fn() });
  registerWindowPolicy({ ipcMain: { handle: (channel: string, fn: Function) => handlers.set(channel, fn) }, window, pageUrl, platform:"win32", ...options });
  return { pageUrl, window, handlers, event: { sender: contents, senderFrame: contents.mainFrame }, open: contents.setWindowOpenHandler.mock.calls[0]![0] };
}
describe("OLeaf native window policy", () => {
  it("round-trips the smallest video-only 16:9 mini window through persistence",()=>{
    const bounds={x:10,y:10,width:320,height:180};
    expect(validMiniBounds(bounds)).toEqual(bounds);
    const clamped=clampMiniBounds(bounds,{x:0,y:0,width:1920,height:1080});
    expect(clamped).toEqual(bounds);
    expect(validMiniBounds(clamped)).toEqual(bounds);
  });
  it("rejects corrupt persisted bounds and shrinks oversized windows into a negative-coordinate monitor", () => {
    expect(validMiniBounds({ x: 1, y: 2, width: "640", height: 432 })).toBeNull();
    expect(validMiniBounds({ x: NaN, y: 2, width: 640, height: 432 })).toBeNull();
    expect(validMiniBounds({ x: 1, y: 2, width: 640, height: 432, parent: "discard" })).toEqual({ x: 1, y: 2, width: 640, height: 432 });
    const result = clampMiniBounds({ x: 3000, y: 1000, width: 1920, height: 1152 }, { x: -1280, y: 0, width: 1280, height: 720 });
    expect(result.x).toBeGreaterThanOrEqual(-1280); expect(result.x + result.width).toBeLessThanOrEqual(0);
    expect(result.y).toBeGreaterThanOrEqual(0); expect(result.y + result.height).toBeLessThanOrEqual(720);
    expect(result.width / result.height).toBeCloseTo(16 / 9, 2);
  });
  it("restores mini bounds inside the current monitor and persists debounced owned-window movement", async () => {
    vi.useFakeTimers();
    const screen = Object.assign(new EventEmitter(), { getDisplayMatching: vi.fn(() => ({ workArea: { x: 0, y: 0, width: 1280, height: 720 } })) });
    const boundsStore = { load: () => ({ x: 3000, y: 2000, width: 640, height: 432, ignored: "discard" }), save: vi.fn() };
    const f = setup({ screen, boundsStore });
    try {
      f.handlers.get("vila:window:mini:authorize")!(f.event);
      const request = { url: "about:blank", frameName: "oleaf-mini", referrer: { url: f.pageUrl } };
      expect(f.open(request).overrideBrowserWindowOptions).toMatchObject({ x: 640, y: 360, width: 640, height: 360 });
      let bounds = { x: 100, y: 100, width: 640, height: 432 };
      const childContents = Object.assign(new EventEmitter(), { setWindowOpenHandler: vi.fn() });
      const child = Object.assign(new EventEmitter(), { webContents: childContents, isDestroyed: () => false, destroy: vi.fn(), setAlwaysOnTop: vi.fn(), setAspectRatio: vi.fn(), getBounds: () => bounds, setBounds: vi.fn((next) => { bounds = next; }) });
      f.window.webContents.emit("did-create-window", child, request);
    expect(child.setAspectRatio).toHaveBeenCalledWith(16 / 9);
      child.emit("move"); child.emit("resize");
      expect(boundsStore.save).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(250); expect(boundsStore.save).toHaveBeenCalledExactlyOnceWith(bounds);
      bounds = { ...bounds, x: 4000, y: 3000 }; screen.emit("display-removed");
      expect(child.setBounds).toHaveBeenLastCalledWith({ x: 640, y: 360, width: 640, height: 360 });
      child.emit("closed"); expect(screen.listenerCount("display-removed")).toBe(0);
    } finally { f.window.emit("closed"); vi.useRealTimers(); }
  });
  it("preserves the existing user profile and isolates explicit test profiles", () => {
    const appData=path.join(tmpdir(),"oleaf-appdata"), testProfile=path.join(tmpdir(),"oleaf-check");
    expect(previewProfile({ appData, portable: true, env: {} })).toBe(path.join(appData,"VilaConexoes-P2P"));
    expect(previewProfile({ appData, portable: true, env: { OLEAF_TEST_PROFILE: testProfile, OLEAF_TEST_HEADLESS: "1" } })).toBe(testProfile);
    expect(() => previewProfile({ appData, env: { OLEAF_TEST_PROFILE: path.join(appData,"VilaConexoes-P2P") } })).toThrow("separado");
    expect(() => previewProfile({ appData, env: { OLEAF_TEST_PROFILE: "relative" } })).toThrow("absoluto");
  });
  it("applies Mac theme changes through the owner without calling Windows overlay APIs",()=>{
    const {handlers,event,window}=setup({platform:"darwin"});
    handlers.get("vila:window:appearance")!(event,{theme:"ultra"});
    expect(window.setBackgroundColor).toHaveBeenCalledWith("#000000");
    expect(window.setTitleBarOverlay).not.toHaveBeenCalled();
  });
  it("uses a 38 px native overlay in all three themes with scoped appearance IPC", () => {
    const { handlers, event, window } = setup();
    for (const theme of ["dark", "light", "ultra"]) { expect(titleBarAppearance(theme)).toHaveProperty("height", 38); handlers.get("vila:window:appearance")!(event, { theme }); }
    expect(window.setTitleBarOverlay).toHaveBeenCalledTimes(3);
    expect(() => handlers.get("vila:window:appearance")!({ ...event, senderFrame: {} }, { theme: "dark" })).toThrow();
    expect(() => handlers.get("vila:window:appearance")!(event, { theme: "unknown" })).toThrow();
  });
  it("allows a single granted blank mini window and hardens its independent lifetime", () => {
    const { handlers, event, open, pageUrl, window } = setup();
    // Chromium reports only the origin under strict-origin-when-cross-origin for about:blank.
    const request = { url: "about:blank", frameName: "oleaf-mini", referrer: { url: new URL(pageUrl).origin + "/" } };
    expect(open(request)).toEqual({ action: "deny" });
    expect(() => handlers.get("vila:window:mini:authorize")!({ ...event, senderFrame: { url: pageUrl } })).toThrow();
    handlers.get("vila:window:mini:authorize")!(event);
    expect(open({ ...request, url: "https://outside.test" })).toEqual({ action: "deny" });
    const result = open(request);
    expect(result.action).toBe("allow");
    expect(result.overrideBrowserWindowOptions).toMatchObject({ alwaysOnTop: true, width: 520, height: 293, minWidth: 320, minHeight: 180, webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true, preload: undefined } });
    expect(result.overrideBrowserWindowOptions).toMatchObject({frame:false,hasShadow:false,thickFrame:false});
    expect(result.overrideBrowserWindowOptions.parent).toBeUndefined();
    expect(open(request)).toEqual({ action: "deny" });
    const childContents = Object.assign(new EventEmitter(), { setWindowOpenHandler: vi.fn(), getURL: () => "about:blank" });
    const child = Object.assign(new EventEmitter(), { webContents: childContents, isDestroyed: () => false, destroy: vi.fn(), setAlwaysOnTop: vi.fn() });
    window.webContents.emit("did-create-window", child, request);
    const navigation = { preventDefault: vi.fn() }; childContents.emit("will-navigate", navigation, "https://outside.test"); expect(navigation.preventDefault).toHaveBeenCalled();
    expect(childContents.setWindowOpenHandler.mock.calls[0]![0]({ url: "about:blank" })).toEqual({ action: "deny" });
    window.emit("closed"); expect(child.destroy).toHaveBeenCalledOnce();
  });
  it("expires mini grants and rejects unrelated names or referrers", () => {
    const { handlers, event, open, pageUrl } = setup();
    const now = vi.spyOn(Date, "now").mockReturnValue(1000);
    try {
      handlers.get("vila:window:mini:authorize")!(event);
      expect(open({ url: "about:blank", frameName: "other", referrer: { url: pageUrl } })).toEqual({ action: "deny" });
      expect(open({ url: "about:blank", frameName: "oleaf-mini", referrer: { url: "https://outside.test" } })).toEqual({ action: "deny" });
      now.mockReturnValue(5000);
      expect(open({ url: "about:blank", frameName: "oleaf-mini", referrer: { url: pageUrl } })).toEqual({ action: "deny" });
    } finally { now.mockRestore(); }
  });
});
