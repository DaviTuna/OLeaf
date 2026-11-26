import { expect, it, vi } from "vitest";
import type { CaptureSession } from "./capture-session";
import { startRoomCapture } from "./guarded-capture";
it("refuses a stale room picker before native acquisition and revokes a room lost during acquisition", async () => {
  let current: string | null = null, finish!: (value: boolean) => void;
  const capture = { start: vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; })), stop: vi.fn() };
  const source = { id: "screen", name: "Tela", type: "screen" as const, thumbnail: "" }, audio = { mode: "none" as const, apps: [] };
  expect(await startRoomCapture(capture as unknown as CaptureSession, source, audio, "old-room", () => current)).toBe(false);
  expect(capture.start).not.toHaveBeenCalled();
  current = "room";
  const starting = startRoomCapture(capture as unknown as CaptureSession, source, audio, "room", () => current);
  current = null; finish(true);
  expect(await starting).toBe(false); expect(capture.stop).toHaveBeenCalledOnce();
});
