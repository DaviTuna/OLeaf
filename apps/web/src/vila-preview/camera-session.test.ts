import { it, expect, vi } from "vitest";
import { CameraSession } from "./camera-session";
it("camera never requests microphone and stop releases the device", async () => {
  const track = {
    stop: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  const getUserMedia = vi.fn(async () => stream),
    authorize = vi.fn(async () => {});
  const camera = new CameraSession({ getUserMedia, authorize });
  expect(await camera.start("device-1")).toBe(true);
  expect(getUserMedia).toHaveBeenCalledWith(
    expect.objectContaining({
      audio: false,
      video: expect.objectContaining({ deviceId: { exact: "device-1" } }),
    }),
  );
  expect(authorize).toHaveBeenCalledOnce();
  camera.stop();
  expect(track.stop).toHaveBeenCalledOnce();
  expect(camera.getSnapshot().stream).toBeNull();
});
it("a cancelled pending camera cannot turn itself back on", async () => {
  let done!: (stream: MediaStream) => void;
  const stop = vi.fn();
  const camera = new CameraSession({
    getUserMedia: () => new Promise((r) => (done = r)),
  });
  const pending = camera.start();
  await Promise.resolve();
  camera.stop();
  done({
    getTracks: () => [{ stop }],
    getVideoTracks: () => [{ stop }],
  } as unknown as MediaStream);
  expect(await pending).toBe(false);
  expect(stop).toHaveBeenCalledOnce();
  expect(camera.getSnapshot().stream).toBeNull();
});
