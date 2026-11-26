import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
const { MacAudioRouter, normalizeMacRoute } = createRequire(import.meta.url)("../preview-mac-audio.cjs");

function fixture(autoReady = true) {
  const children: any[] = [], send = vi.fn();
  const spawnProcess = vi.fn(() => {
    const child: any = new EventEmitter();
    child.stdin = new PassThrough(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.exitCode = null;
    const close = () => { if (child.exitCode === null) { child.exitCode = 0; child.emit("close", 0); } };
    child.kill = vi.fn(close); child.stdin.on("finish", () => queueMicrotask(close));
    children.push(child);
    if(autoReady) queueMicrotask(() => child.stderr.write('{"type":"ready"}\n'));
    return child;
  });
  return {router: new MacAudioRouter({send, spawnProcess, executable:"/owned/oleaf-audio", available:()=>true, ownerPid:42}), children, send, spawnProcess};
}
describe("macOS application audio", () => {
  it("allows the first macOS permission prompt time to complete while keeping a bounded startup", async () => {
    vi.useFakeTimers();
    const f=fixture(false);
    try {
      const pending=f.router.start({mode:"all",apps:[]});
      const rejected=expect(pending).rejects.toThrow("prazo");
      await vi.advanceTimersByTimeAsync(9000);
      expect(f.children[0].kill).not.toHaveBeenCalled();
      expect(f.router.pending).not.toBeNull();
      await vi.advanceTimersByTimeAsync(52_000);
      await rejected;
      expect(f.router.pending).toBeNull();
    } finally {f.router.close();vi.useRealTimers();}
  });
  it("uses bundle IDs without accepting Windows executables or filesystem paths", () => {
    expect(normalizeMacRoute({mode:"include", apps:["com.apple.Music", "com.apple.Music", "com.example.Player"]}))
      .toEqual({mode:"include", apps:["com.apple.Music", "com.example.Player"]});
    for (const apps of [[], ["C:/music.exe"], ["music.exe"], ["/Applications/Music.app"], ["com.apple.Music\n"]])
      expect(() => normalizeMacRoute({mode:"include",apps})).toThrow();
    expect(normalizeMacRoute({mode:"window",apps:["ignored"]})).toEqual({mode:"window",apps:[]});
  });
  it("binds window audio to a granted macOS CGWindowID, never a renderer supplied process", async () => {
    const f = fixture();
    for (const source of [undefined,"screen:1:0","window:0:0","window:4294967296:0"])
      await expect(f.router.start({mode:"window",apps:[]},source)).rejects.toThrow();
    expect(f.spawnProcess).not.toHaveBeenCalled();
    const capture = await f.router.start({mode:"window",apps:[],pid:999},"window:12345:0");
    expect(JSON.parse(f.children[0].stdin.read().toString())).toEqual({mode:"window",apps:[],windowId:12345,ownerPid:42});
    f.router.commit(capture.id); f.children[0].stdout.write(Buffer.alloc(7680 * 10));
    expect(f.send).toHaveBeenCalledTimes(4);
    await f.router.stop(capture.id);
  });
  it("preserves scoped app filters and stops after an error without restarting global audio", async () => {
    const f = fixture(), capture = await f.router.start({mode:"exclude",apps:["com.apple.Music"]});
    expect(JSON.parse(f.children[0].stdin.read().toString())).toMatchObject({mode:"exclude",apps:["com.apple.Music"]});
    f.router.commit(capture.id);
    f.children[0].stderr.write('{"type":"error","message":"Permission denied"}\n');
    await vi.waitFor(() => expect(f.children[0].exitCode).toBe(0));
    expect(f.spawnProcess).toHaveBeenCalledTimes(1);
    expect(f.send).toHaveBeenCalledWith("vila:audio:error",{id:capture.id,message:"Permission denied"});
  });
});
