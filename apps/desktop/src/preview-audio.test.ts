import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
const { NativeAudioRouter, normalizeRoute } = createRequire(import.meta.url)("../preview-audio.cjs");

function fixture(autoReady = true) {
  const children: any[] = [];
  const send = vi.fn();
  const spawnProcess = vi.fn(() => {
    const child: any = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.stdin = new PassThrough(); child.exitCode = null;
    const close = () => { if (child.exitCode === null) { child.exitCode = 0; child.emit("close", 0); } };
    child.stdin.on("finish", () => queueMicrotask(close)); child.kill = vi.fn(close);
    children.push(child);
    if (autoReady) queueMicrotask(() => child.stderr.write(JSON.stringify({ type: "ready" }) + "\n"));
    return child;
  });
  const router = new NativeAudioRouter({ send, spawnProcess, available: () => true, executable: "owned-helper.exe", ownerPid: 42 });
  return { router, children, send, spawnProcess };
}
describe("application audio route and native ownership", () => {
  it("binds automatic window audio to the selected HWND and never accepts an arbitrary or screen handle", async () => {
    expect(normalizeRoute({mode:"window",apps:["other.exe"]})).toEqual({mode:"window",apps:[]});
    const f=fixture();
    await expect(f.router.start({mode:"window",apps:[]})).rejects.toThrow();
    await expect(f.router.start({mode:"window",apps:[]},"screen:42:0")).rejects.toThrow();
    expect(f.spawnProcess).not.toHaveBeenCalled();
    const started=await f.router.start({mode:"window",apps:[]},"window:4294967338:0");
    const config=JSON.parse(f.children[0].stdin.read().toString());
    expect(config).toMatchObject({mode:"window",windowHandle:"4294967338",apps:[],ownerPid:42});
    await f.router.stop(started.id);
  });
  it("normalizes app identities and rejects an empty or malformed filter", () => {
    expect(normalizeRoute({ mode: "exclude", apps: ["Discord.EXE", "discord.exe", "Spotify.exe"] })).toEqual({ mode: "exclude", apps: ["discord.exe", "spotify.exe"] });
    expect(() => normalizeRoute({ mode: "include", apps: [] })).toThrow("pelo menos");
    expect(() => normalizeRoute({ mode: "exclude", apps: ["C:/secret.exe"] })).toThrow("inválida");
    expect(() => normalizeRoute({ mode: "invented", apps: [] })).toThrow("inválido");
  });
  it("bounds queued PCM and accepts each acknowledgement only once", async () => {
    const { router, children, send } = fixture();
    const capture = await router.start({ mode: "exclude", apps: ["Discord.exe"] });
    router.commit(capture.id);
    children[0].stdout.write(Buffer.alloc(7680 * 12));
    expect(send).toHaveBeenCalledTimes(4);
    expect(router.active.get(capture.id).inflight.size).toBe(4);
    router.acknowledge({ id: capture.id, sequence: 0 }); router.acknowledge({ id: capture.id, sequence: 0 });
    children[0].stdout.write(Buffer.alloc(7680 * 12));
    expect(send).toHaveBeenCalledTimes(5);
    expect(router.active.get(capture.id).remainder.length).toBeLessThan(7680);
    await router.stop(capture.id);
  });
  it("does not let stale cleanup stop a replacement capture", async () => {
    const { router, children } = fixture();
    const first = await router.start({ mode: "all", apps: [] });
    router.commit(first.id);
    const second = await router.start({ mode: "include", apps: ["music.exe"] });
    router.commit(second.id);
    await router.stop(first.id);
    expect(router.active.has(second.id)).toBe(true);
    expect(children[1].exitCode).toBeNull();
    await router.stop(second.id);
    expect(children.every(child => child.exitCode === 0)).toBe(true);
  });
  it("cancels a helper that is still initializing", async () => {
    const { router } = fixture(false);
    const started = router.start({ mode: "all", apps: [] });
    const rejected = expect(started).rejects.toThrow("cancelada");
    expect(router.pending).not.toBeNull();
    router.cancelPending();
    await rejected;
    expect(router.pending).toBeNull();
  });
  it("reports runtime errors and stops instead of falling back to all audio", async () => {
    const { router, children, send, spawnProcess } = fixture();
    const capture = await router.start({ mode: "include", apps: ["music.exe"] });
    router.commit(capture.id);
    children[0].stderr.write(JSON.stringify({ type: "error", message: "Fonte encerrada" }) + "\n");
    await vi.waitFor(() => expect(router.active.has(capture.id)).toBe(false));
    expect(send).toHaveBeenCalledWith("vila:audio:error", { id: capture.id, message: "Fonte encerrada" });
    expect(spawnProcess).toHaveBeenCalledTimes(1);
  });
});

describe("transactional native audio replacement", () => {
  const all = { mode: "all", apps: [] };
  const filtered = { mode: "include", apps: ["music.exe"] };
  const status = (child: { stderr: PassThrough }, value: object) =>
    child.stderr.write(JSON.stringify(value) + "\n");

  async function replacementFixture() {
    const f = fixture(false);
    const started = f.router.start(all);
    await vi.waitFor(() => expect(f.children).toHaveLength(1));
    const previous = f.children[0];
    status(previous, { type: "ready" });
    const first = await started;
    f.router.commit(first.id);
    const next = f.router.start(filtered);
    await vi.waitFor(() => expect(f.children).toHaveLength(2));
    return { ...f, previous, first, next, candidate: f.children[1] };
  }

  it("keeps emitting the previous PCM when the candidate fails before ready", async () => {
    const f = await replacementFixture();
    const rejected = expect(f.next).rejects.toThrow("Filtro indisponível");
    f.previous.stdout.write(Buffer.alloc(7680));
    status(f.candidate, { type: "error", message: "Filtro indisponível" });
    await rejected;
    expect(f.send).toHaveBeenCalledExactlyOnceWith("vila:audio:chunk", expect.objectContaining({ id: f.first.id }));
    expect(f.previous.exitCode).toBeNull();
    await vi.waitFor(() => expect(f.candidate.exitCode).toBe(0));
    await f.router.stop(f.first.id);
  });

  it("cancels only the pending helper before ready", async () => {
    const f = await replacementFixture();
    const rejected = expect(f.next).rejects.toThrow("cancelada");
    f.router.cancelPending();
    await rejected;
    expect(f.previous.exitCode).toBeNull();
    await vi.waitFor(() => expect(f.candidate.exitCode).toBe(0));
    await f.router.stop(f.first.id);
  });

  it("cancels a ready but unconfirmed helper without stopping the active capture", async () => {
    const f = await replacementFixture();
    status(f.candidate, { type: "ready" });
    const second = await f.next;
    f.router.cancelPending();
    await vi.waitFor(() => expect(f.candidate.exitCode).toBe(0));
    f.previous.stdout.write(Buffer.alloc(7680));
    expect(f.send).toHaveBeenCalledExactlyOnceWith("vila:audio:chunk", expect.objectContaining({ id: f.first.id }));
    expect(f.previous.exitCode).toBeNull();
    expect(() => f.router.commit(second.id)).toThrow("cancelada");
    await f.router.stop(f.first.id);
  });

  it("preserves the active helper if the ready candidate fails before confirmation", async () => {
    const f = await replacementFixture();
    status(f.candidate, { type: "ready" });
    const second = await f.next;
    status(f.candidate, { type: "error", message: "Fonte encerrada" });
    await vi.waitFor(() => expect(f.candidate.exitCode).toBe(0));
    expect(f.send).toHaveBeenCalledExactlyOnceWith("vila:audio:error", {
      id: second.id, message: "Fonte encerrada",
    });
    expect(f.previous.exitCode).toBeNull();
    await f.router.stop(f.first.id);
  });

  it("forwards only confirmed PCM until the renderer retires the replaced source by ID", async () => {
    const f = await replacementFixture();
    status(f.candidate, { type: "ready" });
    const second = await f.next;
    f.candidate.stdout.write(Buffer.alloc(7680));
    expect(f.send).not.toHaveBeenCalled();
    expect(f.previous.exitCode).toBeNull();
    f.router.commit(second.id);
    expect(f.previous.exitCode).toBeNull();
    await f.router.stop(f.first.id);
    expect(f.previous.exitCode).toBe(0);
    f.router.cancelPending();
    f.candidate.stdout.write(Buffer.alloc(7680));
    expect(f.send).toHaveBeenCalledExactlyOnceWith("vila:audio:chunk", expect.objectContaining({ id: second.id }));
    expect(f.candidate.exitCode).toBeNull();
    await f.router.stop(second.id);
  });

  it("keeps the active capture when pending startup times out", async () => {
    vi.useFakeTimers();
    try {
      const f = await replacementFixture();
      const rejected = expect(f.next).rejects.toThrow("prazo esperado");
      await vi.advanceTimersByTimeAsync(8000);
      await rejected;
      expect(f.previous.exitCode).toBeNull();
      expect(f.candidate.exitCode).toBe(0);
      await f.router.stop(f.first.id);
    } finally {
      vi.useRealTimers();
    }
  });
});
