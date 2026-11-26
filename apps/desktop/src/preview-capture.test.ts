import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";
const { registerCapture } = createRequire(import.meta.url)("../preview-capture.cjs");

function setup(audioRouter?: { commit(id: string): void }, platform = "win32") {
  const pageUrl = "http://127.0.0.1:1470/preview.html";
  const frame = { url: pageUrl };
  const contents = { mainFrame: frame, getURL: () => pageUrl };
  const window = { webContents: contents, isDestroyed: () => false };
  const handlers = new Map<string, (...args: any[]) => any>();
  const session = { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn(), setDisplayMediaRequestHandler: vi.fn() };
  const source = { id: "window:42:0", name: "My window", thumbnail: { toDataURL: () => "data:image/png;base64,AA==" } };
  const desktopCapturer = { getSources: vi.fn().mockResolvedValue([source]) };
  registerCapture({ ipcMain: { handle: (name: string, handler: any) => handlers.set(name, handler), on: vi.fn() }, desktopCapturer, session, getWindow: () => window, pageUrl, audioRouter, platform });
  const event = { sender: contents, senderFrame: frame };
  const request = { frame, securityOrigin: "http://127.0.0.1:1470", videoRequested: true, audioRequested: false };
  return { handlers, session, event, request, source, desktopCapturer };
}

describe("Vila desktop capture authorization", () => {
  it("consumes a Mac bundle filter only for the exact owner selection", async () => {
    const audio={start:vi.fn().mockResolvedValue({id:"mac-audio"})};
    const f=setup(audio as any,"darwin");
    f.source.id="screen:1:0";
    await f.handlers.get("vila:capture:list")!(f.event);
    f.handlers.get("vila:capture:select")!(f.event,{sourceId:f.source.id,audio:{mode:"include",apps:["com.apple.Music"]}});
    await f.session.setDisplayMediaRequestHandler.mock.calls[0]![0](f.request,vi.fn());
    expect(()=>f.handlers.get("vila:audio:start")!(f.event,{mode:"all",apps:[]})).toThrow();
    expect(audio.start).not.toHaveBeenCalled();
    f.handlers.get("vila:capture:select")!(f.event,{sourceId:f.source.id,audio:{mode:"include",apps:["com.apple.Music"]}});
    await f.session.setDisplayMediaRequestHandler.mock.calls[0]![0](f.request,vi.fn());
    await f.handlers.get("vila:audio:start")!(f.event,{mode:"include",apps:["com.apple.Music"]});
    expect(audio.start).toHaveBeenCalledExactlyOnceWith({mode:"include",apps:["com.apple.Music"]},undefined);
  });
  it("forces window audio to the displayed window and consumes that scoped audio grant once", async () => {
    const audio={start:vi.fn().mockResolvedValue({id:"window-audio"})};
    const {handlers,session,event,request,source}=setup(audio as any);
    await handlers.get("vila:capture:list")!(event);
    handlers.get("vila:capture:select")!(event,{sourceId:source.id,audio:{mode:"all",apps:[]}});
    await session.setDisplayMediaRequestHandler.mock.calls[0]![0](request,vi.fn());
    expect(()=>handlers.get("vila:audio:start")!(event,{mode:"all",apps:[]})).toThrow();
    expect(audio.start).not.toHaveBeenCalled();
    handlers.get("vila:capture:select")!(event,{sourceId:source.id,audio:{mode:"window",apps:[]}});
    await session.setDisplayMediaRequestHandler.mock.calls[0]![0](request,vi.fn());
    await handlers.get("vila:audio:start")!(event,{mode:"window",apps:[],windowHandle:"999"});
    expect(audio.start).toHaveBeenCalledExactlyOnceWith({mode:"window",apps:[]},source.id);
    expect(()=>handlers.get("vila:audio:start")!(event,{mode:"window",apps:[]})).toThrow();
  });
  it("restricts native audio confirmation to an identified capture and the owning frame", () => {
    const commit = vi.fn();
    const { handlers, event } = setup({ commit });
    const confirmAudio = handlers.get("vila:audio:commit")!;
    expect(confirmAudio).toBeTypeOf("function");
    expect(() => confirmAudio({ ...event, senderFrame: { url: event.senderFrame.url } }, "known-id"))
      .toThrow("não autorizada");
    expect(() => confirmAudio(event, "")).toThrow("Captura inválida");
    expect(commit).not.toHaveBeenCalled();
    confirmAudio(event, "known-id");
    expect(commit).toHaveBeenCalledExactlyOnceWith("known-id");
  });
  it("authorizes camera video once for the owner and denies microphone, children and subframes", () => {
    const { handlers, session, event } = setup(), callback = vi.fn();
    const permission = session.setPermissionRequestHandler.mock.calls[0]![0];
    const details = { isMainFrame: true, requestingUrl: event.senderFrame.url, securityOrigin: "http://127.0.0.1:1470", mediaTypes: ["video"] };
    permission(event.sender, "media", callback, details); expect(callback).toHaveBeenLastCalledWith(false);
    expect(() => handlers.get("vila:camera:authorize")!({ ...event, senderFrame: { url: event.senderFrame.url } })).toThrow();
    handlers.get("vila:camera:authorize")!(event);
    permission({ ...event.sender }, "media", callback, details); expect(callback).toHaveBeenLastCalledWith(false);
    permission(event.sender, "media", callback, { ...details, isMainFrame: false }); expect(callback).toHaveBeenLastCalledWith(false);
    permission(event.sender, "media", callback, details); expect(callback).toHaveBeenLastCalledWith(true);
    permission(event.sender, "media", callback, details); expect(callback).toHaveBeenLastCalledWith(false);
    handlers.get("vila:camera:authorize")!(event);
    permission(event.sender, "media", callback, { ...details, mediaTypes: ["audio", "video"] }); expect(callback).toHaveBeenLastCalledWith(false);
    permission(event.sender, "media", callback, details); expect(callback).toHaveBeenLastCalledWith(false);
    handlers.get("vila:camera:authorize")!(event);
    handlers.get("vila:capture:clear")!(event);
    permission(event.sender, "media", callback, details); expect(callback).toHaveBeenLastCalledWith(false);
  });
  it("expires camera grants while keeping media permission checks denied", () => {
    const { handlers, session, event } = setup(), callback = vi.fn(), now = vi.spyOn(Date, "now").mockReturnValue(1000);
    try {
      handlers.get("vila:camera:authorize")!(event);
      const details = { isMainFrame: true, requestingUrl: event.senderFrame.url, securityOrigin: "http://127.0.0.1:1470", mediaTypes: ["video"] };
      expect(session.setPermissionCheckHandler.mock.calls[0]![0](event.sender, "media", details.securityOrigin, { ...details, mediaType: "video" })).toBe(false);
      now.mockReturnValue(12000);
      session.setPermissionRequestHandler.mock.calls[0]![0](event.sender, "media", callback, details);
      expect(callback).toHaveBeenLastCalledWith(false);
    } finally { now.mockRestore(); }
  });
  it("accepts Electron 43.4 display requests reported as media with no device types only after a source selection", async () => {
    const { handlers, session, event, source } = setup();
    const requestPermission = session.setPermissionRequestHandler.mock.calls[0]![0];
    const details = { isMainFrame: true, requestingUrl: event.senderFrame.url, securityOrigin: "http://127.0.0.1:1470/", mediaTypes: [] };
    const callback = vi.fn();
    requestPermission(event.sender, "media", callback, details);
    expect(callback).toHaveBeenLastCalledWith(false);
    await handlers.get("vila:capture:list")!(event);
    handlers.get("vila:capture:select")!(event, { sourceId: source.id, audio: { mode: "none", apps: [] } });
    requestPermission(event.sender, "media", callback, details);
    expect(callback).toHaveBeenLastCalledWith(true);
    for (const mediaTypes of [["audio"], ["video"], ["audio", "video"]]) {
      requestPermission(event.sender, "media", callback, { ...details, mediaTypes });
      expect(callback).toHaveBeenLastCalledWith(false);
    }
    requestPermission(event.sender, "media", callback, { ...details, isMainFrame: false });
    expect(callback).toHaveBeenLastCalledWith(false);
    handlers.get("vila:capture:clear")!(event);
    requestPermission(event.sender, "media", callback, details);
    expect(callback).toHaveBeenLastCalledWith(false);
  });
  it("denies microphone/camera and unauthorized frames", async () => {
    const { session, handlers, event } = setup();
    const permission = session.setPermissionRequestHandler.mock.calls[0]![0];
    const callback = vi.fn();
    permission(event.sender, "media", callback, { isMainFrame: true });
    expect(callback).toHaveBeenCalledWith(false);
    permission(event.sender, "clipboard-sanitized-write", callback, { isMainFrame: true });
    expect(callback).toHaveBeenLastCalledWith(true);
    permission(event.sender, "clipboard-read", callback, { isMainFrame: true });
    expect(callback).toHaveBeenLastCalledWith(false);
    permission(event.sender, "clipboard-sanitized-write", callback, { isMainFrame: false });
    expect(callback).toHaveBeenLastCalledWith(false);
    await expect(handlers.get("vila:capture:list")!({ ...event, senderFrame: { url: event.senderFrame.url } })).rejects.toThrow("não autorizada");
  });
  it("grants one selected display request and does not reuse it", async () => {
    const { handlers, session, event, request, source } = setup();
    await handlers.get("vila:capture:list")!(event);
    handlers.get("vila:capture:select")!(event, { sourceId: source.id, audio: { mode: "none", apps: [] } });
    const grant = session.setDisplayMediaRequestHandler.mock.calls[0]![0];
    const callback = vi.fn();
    await grant(request, callback);
    expect(callback).toHaveBeenLastCalledWith({ video: source });
    await grant(request, callback);
    expect(callback).toHaveBeenLastCalledWith({});
  });
  it("does not turn a video-only choice into a system-audio grant", async () => {
    const { handlers, session, event, request, source } = setup();
    await handlers.get("vila:capture:list")!(event);
    handlers.get("vila:capture:select")!(event, { sourceId: source.id, audio: { mode: "none", apps: [] } });
    const callback = vi.fn();
    await session.setDisplayMediaRequestHandler.mock.calls[0]![0]({ ...request, audioRequested: true }, callback);
    expect(callback).toHaveBeenCalledWith({});
  });
  it("denies a selected source that has closed before capture", async () => {
    const { handlers, session, event, request, source, desktopCapturer } = setup();
    await handlers.get("vila:capture:list")!(event);
    handlers.get("vila:capture:select")!(event, { sourceId: source.id, audio: { mode: "none", apps: [] } });
    desktopCapturer.getSources.mockResolvedValueOnce([]);
    const callback = vi.fn();
    await session.setDisplayMediaRequestHandler.mock.calls[0]![0](request, callback);
    expect(callback).toHaveBeenCalledWith({});
  });
  it("revokes a request cancelled while Windows is resolving the source", async () => {
    const { handlers, session, event, request, source, desktopCapturer } = setup();
    await handlers.get("vila:capture:list")!(event);
    handlers.get("vila:capture:select")!(event, { sourceId: source.id, audio: { mode: "none", apps: [] } });
    let resolve!: (value: any[]) => void;
    desktopCapturer.getSources.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    const callback = vi.fn();
    const granting = session.setDisplayMediaRequestHandler.mock.calls[0]![0](request, callback);
    handlers.get("vila:capture:clear")!(event);
    resolve([source]); await granting;
    expect(callback).toHaveBeenCalledWith({});
  });
});
