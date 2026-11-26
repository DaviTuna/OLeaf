import { describe, expect, it, vi } from "vitest";
import { CaptureSession, type CaptureDesktop } from "./capture-session";
import { startProcessAudio } from "./process-audio";

function fakeStream() {
  const track = new EventTarget() as MediaStreamTrack;
  Object.assign(track, {
    kind: "video",
    readyState: "live",
    stop: vi.fn(() => {
      Object.assign(track, { readyState: "ended" });
    }),
    getSettings: () => ({ width: 1280, height: 720, frameRate: 30 }),
  });
  const tracks = [track];
  const stream = {
    getTracks: () => tracks,
    getVideoTracks: () => tracks.filter((item) => item.kind === "video"),
    getAudioTracks: () => tracks.filter((item) => item.kind === "audio"),
    addTrack: (item: MediaStreamTrack) => tracks.push(item),
    removeTrack: (item: MediaStreamTrack) => {
      const index = tracks.indexOf(item);
      if (index >= 0) tracks.splice(index, 1);
    },
  } as unknown as MediaStream;
  return { stream, track };
}
const source = {
  id: "screen:42:0",
  name: "Minha tela",
  type: "screen" as const,
  thumbnail: "",
};
describe("live quality updates", () => {
  const q={resolution:1080,fps:60,bitrate:12,mode:"custom" as const,priority:"balanced" as const};
  it("restarts changed capture settings transactionally instead of applying constraints to a running display track", async () => {
    const old=fakeStream(),next=fakeStream();
    Object.assign(old.track,{applyConstraints:vi.fn(()=>new Promise(()=>{}))});
    let release!:(stream:MediaStream)=>void;
    const get=vi.fn().mockResolvedValueOnce(old.stream).mockImplementationOnce(()=>new Promise(r=>release=r));
    const {capture}=setup(get);
    await capture.start(source,{mode:"none",apps:[]},{...q,resolution:720,fps:30});
    const change=capture.setQuality(q);
    await vi.waitFor(()=>expect(get).toHaveBeenCalledTimes(2));
    expect(capture.getSnapshot().stream).toBe(old.stream);expect(old.track.stop).not.toHaveBeenCalled();
    release(next.stream);await change;
    expect(capture.getSnapshot().stream).toBe(next.stream);expect(old.track.stop).toHaveBeenCalledOnce();
    expect(old.track.applyConstraints).not.toHaveBeenCalled();expect(capture.getSnapshot().quality).toEqual(q);
    capture.stop();
  });
  it("retains the current capture and its quality if restarting fails",async()=>{
    const old=fakeStream();const get=vi.fn().mockResolvedValueOnce(old.stream).mockRejectedValueOnce(new Error("capture failed"));
    const {capture}=setup(get);const previous={...q,resolution:720,fps:30};
    await capture.start(source,{mode:"none",apps:[]},previous);
    await expect(capture.setQuality(q)).rejects.toThrow("capture failed");
    expect(capture.getSnapshot().stream).toBe(old.stream);expect(old.track.readyState).toBe("live");expect(capture.getSnapshot().quality).toEqual(previous);
    capture.stop();
  });
  it("changes only the sender policy without restarting capture when resolution and fps stay the same",async()=>{
    const old=fakeStream();const get=vi.fn().mockResolvedValue(old.stream);const {capture}=setup(get);
    await capture.start(source,{mode:"none",apps:[]},q);await capture.setQuality({...q,bitrate:24});
    expect(get).toHaveBeenCalledOnce();expect(capture.getSnapshot().quality?.bitrate).toBe(24);expect(old.track.readyState).toBe("live");capture.stop();
  });
  it("bounds a stuck replacement and releases its late video without stopping the previous capture",async()=>{
    vi.useFakeTimers();
    const old=fakeStream(),late=fakeStream();let release!:(s:MediaStream)=>void;
    const get=vi.fn().mockResolvedValueOnce(old.stream).mockImplementationOnce(()=>new Promise(r=>release=r));
    const {capture}=setup(get);
    try {
      await capture.start(source,{mode:"none",apps:[]},{...q,resolution:720,fps:30});
      const change=capture.setQuality(q);const rejected=expect(change).rejects.toThrow("não respondeu");
      await vi.advanceTimersByTimeAsync(10_000);await rejected;
      expect(capture.getSnapshot().pending).toBe(false);expect(capture.getSnapshot().stream).toBe(old.stream);expect(old.track.readyState).toBe("live");
      release(late.stream);await vi.advanceTimersByTimeAsync(0);expect(late.track.stop).toHaveBeenCalledOnce();
    } finally {capture.stop();vi.useRealTimers();}
  });
});
function setup(getDisplayMedia: () => Promise<MediaStream>) {
  const desktop: CaptureDesktop = {
    listSources: vi.fn(),
    selectSource: vi.fn().mockResolvedValue(undefined),
    clearSelection: vi.fn().mockResolvedValue(undefined),
    listAudioApps: vi.fn(),
    startAudio: vi.fn(),
    commitAudio: vi.fn(),
    stopAudio: vi.fn(),
    onAudioChunk: vi.fn(),
    onAudioError: vi.fn(),
  };
  const audioTrack = new EventTarget() as MediaStreamTrack;
  Object.assign(audioTrack, { kind: "audio", stop: vi.fn() });
  return {
    desktop,
    capture: new CaptureSession({
      desktop,
      getDisplayMedia,
      startAudio: async () => ({
        track: audioTrack,
        stop: () => audioTrack.stop(),
      }),
    }),
  };
}

describe("real screen capture lifecycle", () => {
  it("automatically narrows any enabled window-audio choice to its own process and never requests browser-wide audio",async()=>{
    const {stream}=fakeStream();const get=vi.fn().mockResolvedValue(stream);const {desktop}=setup(get);const audio=vi.fn().mockResolvedValue({track:{kind:"audio",stop:vi.fn()},stop:vi.fn()});
    const capture=new CaptureSession({desktop,getDisplayMedia:get,startAudio:audio});
    const windowSource={...source,id:"window:42:0",type:"window" as const};
    expect(await capture.start(windowSource,{mode:"all",apps:[]})).toBe(true);
    expect(desktop.selectSource).toHaveBeenCalledWith({sourceId:windowSource.id,audio:{mode:"window",apps:[]}});
    expect(audio.mock.calls[0]![0]).toEqual({mode:"window",apps:[]});expect(get.mock.calls[0]![0].audio).toBe(false);
    expect(capture.getSnapshot().route).toEqual({mode:"window",apps:[]});capture.stop();
  });
  it("identifies a screen permission failure without mixing it with an audio or user-cancel error", async () => {
    const error = new DOMException("Permission denied", "NotAllowedError");
    const { capture } = setup(async () => {
      throw error;
    });
    expect(await capture.start(source, { mode: "none", apps: [] })).toBe(false);
    expect(capture.getSnapshot().error).toContain("imagem da tela");
    expect(capture.getSnapshot().failure).toMatchObject({
      stage: "video",
      code: "NotAllowedError",
    });
    expect(capture.getSnapshot().error).not.toContain("cancelado ou");
  });
  it("reports native audio initialization failures as audio failures", async () => {
    const { stream } = fakeStream();
    const { desktop } = setup(async () => stream);
    const capture = new CaptureSession({
      desktop,
      getDisplayMedia: async () => stream,
      startAudio: async () => {
        throw new Error("Filtro indisponível");
      },
    });
    expect(
      await capture.start(source, { mode: "exclude", apps: ["discord.exe"] }),
    ).toBe(false);
    expect(capture.getSnapshot().failure).toMatchObject({
      stage: "audio",
      code: "Error",
    });
    expect(capture.getSnapshot().error).toContain("áudio da transmissão");
    expect(capture.getSnapshot().stream).toBeNull();
  });
  it("authorizes the selected source before requesting display media, without microphone access", async () => {
    const { stream } = fakeStream();
    const getDisplayMedia = vi.fn().mockResolvedValue(stream);
    const { capture, desktop } = setup(getDisplayMedia);
    expect(await capture.start(source, { mode: "none", apps: [] })).toBe(true);
    expect(desktop.selectSource).toHaveBeenCalledWith({
      sourceId: source.id,
      audio: { mode: "none", apps: [] },
    });
    expect(getDisplayMedia).toHaveBeenCalledWith(
      expect.objectContaining({ audio: false, video: expect.any(Object) }),
    );
    expect(capture.getSnapshot().stream).toBe(stream);
  });
  it("stops all tracks and clears the source when leaving or stopping", async () => {
    const { stream, track } = fakeStream();
    const { capture } = setup(async () => stream);
    await capture.start(source, { mode: "none", apps: [] });
    capture.stop();
    expect(track.stop).toHaveBeenCalledOnce();
    expect(capture.getSnapshot().stream).toBeNull();
  });
  it("discards a capture that completes after the user has left the room", async () => {
    const { stream, track } = fakeStream();
    let resolve!: (value: MediaStream) => void;
    const { capture } = setup(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const started = capture.start(source, { mode: "none", apps: [] });
    await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
    capture.stop();
    resolve(stream);
    expect(await started).toBe(false);
    await vi.waitFor(()=>expect(track.stop).toHaveBeenCalledOnce());
    expect(capture.getSnapshot().stream).toBeNull();
  });
  it("cleans up when Windows ends the source", async () => {
    const { stream, track } = fakeStream();
    const { capture } = setup(async () => stream);
    await capture.start(source, { mode: "all", apps: [] });
    track.dispatchEvent(new Event("ended"));
    expect(capture.getSnapshot().stream).toBeNull();
    expect(track.stop).toHaveBeenCalledOnce();
  });
  it("keeps the previous capture if changing source fails", async () => {
    const { stream, track } = fakeStream();
    const getDisplayMedia = vi
      .fn()
      .mockResolvedValueOnce(stream)
      .mockRejectedValueOnce(new Error("Fonte fechada"));
    const { capture } = setup(getDisplayMedia);
    await capture.start(source, { mode: "none", apps: [] });
    expect(
      await capture.start(
        { ...source, id: "window:99:0" },
        { mode: "none", apps: [] },
      ),
    ).toBe(false);
    expect(capture.getSnapshot().stream).toBe(stream);
    expect(capture.getSnapshot().error).toContain("Fonte fechada");
    expect(track.stop).not.toHaveBeenCalled();
  });
  it("uses only the process-audio track for a filtered route, never system loopback", async () => {
    const { stream } = fakeStream();
    const getDisplayMedia = vi.fn().mockResolvedValue(stream);
    const { capture } = setup(getDisplayMedia);
    const route = { mode: "exclude" as const, apps: ["discord.exe"] };
    expect(await capture.start(source, route)).toBe(true);
    expect(getDisplayMedia).toHaveBeenCalledWith(
      expect.objectContaining({ audio: false }),
    );
    expect(stream.getAudioTracks()).toHaveLength(1);
    expect(capture.getSnapshot().route).toEqual(route);
    capture.stop();
    expect(stream.getAudioTracks()).toHaveLength(0);
  });
  it("immediately releases video when cancelled during audio initialization", async () => {
    const { stream, track } = fakeStream();
    const { desktop } = setup(async () => stream);
    let resolve!: (value: { track: MediaStreamTrack; stop(): void }) => void;
    const capture = new CaptureSession({
      desktop,
      getDisplayMedia: async () => stream,
      startAudio: () =>
        new Promise((r) => {
          resolve = r;
        }),
    });
    const started = capture.start(source, { mode: "all", apps: [] });
    await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
    capture.cancelPending();
    expect(track.stop).toHaveBeenCalledOnce();
    const audio = {
      track: new EventTarget() as MediaStreamTrack,
      stop: vi.fn(),
    };
    resolve(audio);
    expect(await started).toBe(false);
    expect(audio.stop).toHaveBeenCalledOnce();
    expect(track.stop).toHaveBeenCalledOnce();
  });
  it("fails closed if the native audio filter cannot initialize", async () => {
    const { stream, track } = fakeStream();
    const { desktop } = setup(async () => stream);
    const capture = new CaptureSession({
      desktop,
      getDisplayMedia: async () => stream,
      startAudio: async () => {
        throw new Error("Filtro indisponível");
      },
    });
    expect(
      await capture.start(source, { mode: "include", apps: ["music.exe"] }),
    ).toBe(false);
    expect(capture.getSnapshot().stream).toBeNull();
    expect(track.stop).toHaveBeenCalledOnce();
    expect(capture.getSnapshot().error).toContain("Filtro indisponível");
  });
  it("does not publish audio if Windows stops the video while audio is initializing", async () => {
    const { stream, track } = fakeStream();
    const { desktop } = setup(async () => stream);
    let resolve!: (value: { track: MediaStreamTrack; stop(): void }) => void;
    const capture = new CaptureSession({
      desktop,
      getDisplayMedia: async () => stream,
      startAudio: () =>
        new Promise((r) => {
          resolve = r;
        }),
    });
    const started = capture.start(source, { mode: "all", apps: [] });
    await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
    track.dispatchEvent(new Event("ended"));
    const audio = {
      track: new EventTarget() as MediaStreamTrack,
      stop: vi.fn(),
    };
    resolve(audio);
    expect(await started).toBe(false);
    expect(audio.stop).toHaveBeenCalledOnce();
    expect(capture.getSnapshot().stream).toBeNull();
  });
});

describe("screen audio replacement", () => {
  const previousRoute = { mode: "all" as const, apps: [] };
  const nextRoute = { mode: "include" as const, apps: ["music.exe"] };
  const nextSource = { ...source, id: "window:99:0" };

  function fakeAudio() {
    const track = new EventTarget() as MediaStreamTrack;
    Object.assign(track, { kind: "audio", readyState: "live" });
    return { track, stop: vi.fn(), commit: vi.fn() };
  }

  async function replacementFixture() {
    const previousVideo = fakeStream();
    const nextVideo = fakeStream();
    const previousAudio = fakeAudio();
    const nextAudio = fakeAudio();
    const { desktop } = setup(async () => previousVideo.stream);
    let failPrevious!: (message: string) => void;
    let failCandidate!: (message: string) => void;
    let resolveCandidate!: (audio: ReturnType<typeof fakeAudio>) => void;
    let rejectCandidate!: (error: Error) => void;
    const getDisplayMedia = vi.fn()
      .mockResolvedValueOnce(previousVideo.stream)
      .mockResolvedValueOnce(nextVideo.stream);
    const startAudio = vi.fn()
      .mockImplementationOnce(async (_route, onFailure) => {
        failPrevious = onFailure;
        return previousAudio;
      })
      .mockImplementationOnce((_route, onFailure) => {
        failCandidate = onFailure;
        return new Promise((resolve, reject) => {
          resolveCandidate = resolve;
          rejectCandidate = reject;
        });
      });
    const capture = new CaptureSession({ desktop, getDisplayMedia, startAudio });
    expect(await capture.start(source, previousRoute)).toBe(true);
    const started = capture.start(nextSource, nextRoute);
    await vi.waitFor(() => expect(startAudio).toHaveBeenCalledTimes(2));
    return {
      capture, started, previousVideo, previousAudio, nextVideo, nextAudio,
      failPrevious, failCandidate, resolveCandidate, rejectCandidate,
    };
  }

  it("retains the previous video, track and route when the new audio fails to initialize", async () => {
    const f = await replacementFixture();
    f.rejectCandidate(new Error("Falha no filtro"));
    expect(await f.started).toBe(false);
    expect(f.capture.getSnapshot()).toMatchObject({
      stream: f.previousVideo.stream,
      route: previousRoute,
      failure: { stage: "audio", detail: "Falha no filtro" },
    });
    expect(f.previousVideo.stream.getAudioTracks()).toEqual([f.previousAudio.track]);
    expect(f.previousVideo.track.stop).not.toHaveBeenCalled();
    expect(f.previousAudio.stop).not.toHaveBeenCalled();
    expect(f.nextVideo.track.stop).toHaveBeenCalledOnce();
  });

  it("cleans only the candidate when cancellation races with new audio readiness", async () => {
    const f = await replacementFixture();
    f.capture.cancelPending();
    f.resolveCandidate(f.nextAudio);
    f.failCandidate("Tentativa cancelada");
    expect(await f.started).toBe(false);
    expect(f.capture.getSnapshot()).toMatchObject({
      stream: f.previousVideo.stream, route: previousRoute, failure: null,
    });
    expect(f.previousAudio.stop).not.toHaveBeenCalled();
    expect(f.nextVideo.track.stop).toHaveBeenCalledOnce();
    expect(f.nextAudio.stop).toHaveBeenCalledOnce();
    expect(f.nextAudio.commit).not.toHaveBeenCalled();
  });

  it("cancels only the candidate when its video ends during audio startup", async () => {
    const f = await replacementFixture();
    f.nextVideo.track.dispatchEvent(new Event("ended"));
    f.resolveCandidate(f.nextAudio);
    expect(await f.started).toBe(false);
    expect(f.capture.getSnapshot().stream).toBe(f.previousVideo.stream);
    expect(f.previousVideo.track.stop).not.toHaveBeenCalled();
    expect(f.previousAudio.stop).not.toHaveBeenCalled();
    expect(f.nextAudio.stop).toHaveBeenCalledOnce();
  });

  it("rejects a candidate that reports a failure just before commit", async () => {
    const f = await replacementFixture();
    f.resolveCandidate(f.nextAudio);
    f.failCandidate("Captura interrompida durante a preparação");
    expect(await f.started).toBe(false);
    expect(f.capture.getSnapshot().stream).toBe(f.previousVideo.stream);
    expect(f.previousAudio.stop).not.toHaveBeenCalled();
    expect(f.nextAudio.stop).toHaveBeenCalledOnce();
    expect(f.nextAudio.commit).not.toHaveBeenCalled();
  });

  it("retains the previous audio when the desktop rejects confirmation", async () => {
    const f = await replacementFixture();
    f.nextAudio.commit.mockRejectedValue(new Error("Captura de áudio cancelada."));
    f.resolveCandidate(f.nextAudio);
    expect(await f.started).toBe(false);
    expect(f.capture.getSnapshot().stream).toBe(f.previousVideo.stream);
    expect(f.previousVideo.stream.getAudioTracks()).toEqual([f.previousAudio.track]);
    expect(f.previousAudio.stop).not.toHaveBeenCalled();
    expect(f.nextAudio.stop).toHaveBeenCalledOnce();
  });

  it("retains the previous audio when closing the dialog during desktop confirmation", async () => {
    const f = await replacementFixture();
    let confirm!: () => void;
    f.nextAudio.commit.mockImplementation(() => new Promise<void>((r) => { confirm = r; }));
    f.resolveCandidate(f.nextAudio);
    await vi.waitFor(() => expect(f.nextAudio.commit).toHaveBeenCalledOnce());
    f.capture.cancelPending();
    confirm();
    expect(await f.started).toBe(false);
    expect(f.capture.getSnapshot().stream).toBe(f.previousVideo.stream);
    expect(f.previousAudio.stop).not.toHaveBeenCalled();
    expect(f.nextAudio.stop).toHaveBeenCalledOnce();
    expect(f.nextVideo.track.stop).toHaveBeenCalledOnce();
  });

  it("commits ready audio before stopping the replaced source and ignores its late callbacks", async () => {
    const f = await replacementFixture();
    expect(f.previousAudio.stop).not.toHaveBeenCalled();
    expect(f.previousVideo.stream.getAudioTracks()).toEqual([f.previousAudio.track]);
    f.resolveCandidate(f.nextAudio);
    expect(await f.started).toBe(true);
    expect(f.nextAudio.commit).toHaveBeenCalledBefore(f.previousAudio.stop);
    f.failPrevious("Evento obsoleto");
    f.previousVideo.track.dispatchEvent(new Event("ended"));
    expect(f.capture.getSnapshot()).toMatchObject({
      stream: f.nextVideo.stream, route: nextRoute, failure: null,
    });
    expect(f.nextVideo.stream.getAudioTracks()).toEqual([f.nextAudio.track]);
    expect(f.previousAudio.stop).toHaveBeenCalledOnce();
    expect(f.previousVideo.track.stop).toHaveBeenCalledOnce();
    expect(f.nextAudio.stop).not.toHaveBeenCalled();
    expect(f.nextVideo.track.stop).not.toHaveBeenCalled();
  });

  it("releases audio only when the committed replacement reports a runtime failure", async () => {
    const f = await replacementFixture();
    f.resolveCandidate(f.nextAudio);
    expect(await f.started).toBe(true);
    f.failCandidate("O processo de captura foi encerrado");
    expect(f.capture.getSnapshot()).toMatchObject({
      stream: f.nextVideo.stream,
      failure: { stage: "audio", code: "AUDIO_STOPPED" },
    });
    expect(f.nextVideo.stream.getAudioTracks()).toHaveLength(0);
    expect(f.nextVideo.track.stop).not.toHaveBeenCalled();
    expect(f.nextAudio.stop).toHaveBeenCalledOnce();
  });
});

describe("renderer preparation of native audio", () => {
  function audioContextFixture() {
    const resume = vi.fn().mockResolvedValue(undefined);
    const close = vi.fn().mockResolvedValue(undefined);
    const addModule = vi.fn().mockResolvedValue(undefined);
    const track = { stop: vi.fn() };
    vi.stubGlobal("AudioContext", class {
      audioWorklet = { addModule };
      resume = resume;
      close = close;
      createMediaStreamDestination() {
        return { stream: { getAudioTracks: () => [track], getTracks: () => [track] } };
      }
    });
    vi.stubGlobal("AudioWorkletNode", class {
      port = {};
      connect() {}
      disconnect() {}
    });
    const { desktop } = setup(async () => fakeStream().stream);
    vi.mocked(desktop.onAudioChunk).mockReturnValue(() => {});
    vi.mocked(desktop.onAudioError).mockReturnValue(() => {});
    vi.mocked(desktop.startAudio).mockResolvedValue({ id: "prepared", sampleRate: 48000, channels: 2 });
    vi.mocked(desktop.stopAudio).mockResolvedValue(undefined);
    vi.mocked(desktop.commitAudio).mockResolvedValue(undefined);
    return { desktop, resume, close };
  }

  it("never consumes a newer grant after cancellation during local audio preparation", async () => {
    const { desktop, resume, close } = audioContextFixture();
    const abort = new AbortController();
    let finishResume!: () => void;
    resume.mockImplementation(() => new Promise<void>(r => { finishResume = r; }));
    const started = startProcessAudio(desktop, { mode: "all", apps: [] }, vi.fn(), abort.signal);
    try {
      await vi.waitFor(() => expect(resume).toHaveBeenCalledOnce());
      abort.abort();
      finishResume();
      await expect(started).rejects.toMatchObject({ name: "AbortError" });
      expect(desktop.startAudio).not.toHaveBeenCalled();
      expect(close).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("confirms prepared audio by ID only when the capture requests commit", async () => {
    const { desktop, resume } = audioContextFixture();
    try {
      const audio = await startProcessAudio(desktop, { mode: "all", apps: [] }, vi.fn(), new AbortController().signal);
      expect(resume).toHaveBeenCalledBefore(vi.mocked(desktop.startAudio));
      expect(desktop.commitAudio).not.toHaveBeenCalled();
      await audio.commit?.();
      expect(desktop.commitAudio).toHaveBeenCalledExactlyOnceWith("prepared");
      audio.stop();
      expect(desktop.stopAudio).toHaveBeenCalledExactlyOnceWith("prepared");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
