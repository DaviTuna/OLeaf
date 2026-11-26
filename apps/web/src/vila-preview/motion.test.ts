import { describe, expect, it, vi } from "vitest";
import { ModalMotion } from "./motion";
import { CaptureSession } from "./capture-session";

class AnimationDouble {
  currentTime: number | null = 0;
  resolve!: () => void;
  reject!: (reason?: unknown) => void;
  finished = new Promise<void>((resolve, reject) => {
    this.resolve = resolve;
    this.reject = reject;
  });
  cancel = vi.fn(() => this.reject(new Error("cancelled")));
  finish = vi.fn(() => this.resolve());
  constructor(
    readonly frames: Keyframe[],
    readonly options: KeyframeAnimationOptions,
  ) {}
}
function fixture(
  enabled = true,
  origin: DOMRect | null = {
    left: 30,
    top: 50,
    width: 90,
    height: 36,
  } as DOMRect,
) {
  const animations: AnimationDouble[] = [];
  const element = (
    rect = { left: 200, top: 150, width: 540, height: 600 },
  ) => ({
    getBoundingClientRect: vi.fn(() => rect),
    animate: vi.fn((frames: Keyframe[], options: KeyframeAnimationOptions) => {
      const animation = new AnimationDouble(frames, options);
      animations.push(animation);
      return animation as unknown as Animation;
    }),
  });
  const panel = element(),
    backdrop = element(),
    content = element();
  const motion = new ModalMotion(
    { panel, backdrop, content } as unknown as {
      panel: HTMLElement;
      backdrop: HTMLElement;
      content: HTMLElement;
    },
    origin,
    enabled,
  );
  return { motion, panel, backdrop, content, animations };
}
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

describe("Vila modal motion lifecycle without a graphical browser", () => {
  it("releases entry effects so transforms and compositing layers are not retained", async () => {
    const { motion, animations } = fixture();
    motion.open();
    animations.forEach((animation) => animation.finish());
    await flush();
    expect(animations).toHaveLength(3);
    expect(
      animations.every((animation) => animation.cancel.mock.calls.length === 1),
    ).toBe(true);
  });
  it("reveals content after origin growth instead of squashing visible text from the button", () => {
    const { motion, panel, content, backdrop } = fixture();
    motion.open();
    const frames = panel.animate.mock.calls[0]![0];
    expect(frames[0]?.transform).toContain("scale(0.166666");
    expect(frames.at(-1)?.transform).toContain("scale(1, 1)");
    expect(content.animate.mock.calls[0]![0][0]?.opacity).toBe(0);
    expect(content.animate.mock.calls[0]![0].at(-1)?.opacity).toBe(1);
    expect(backdrop.animate.mock.calls[0]![1].duration).toBe(180);
    expect(panel.animate.mock.calls[0]![1].duration).toBe(240);
    motion.destroy();
  });
  it("starts an interrupted close at the current transform and coalesces duplicate closes", async () => {
    const { motion, animations, panel } = fixture();
    motion.open();
    animations.forEach((animation) => {
      animation.currentTime = Number(animation.options.duration) / 2;
    });
    const closing = motion.close();
    expect(motion.close()).toBe(closing);
    const entry = panel.animate.mock.calls[0]![0];
    const exit = panel.animate.mock.calls[1]![0];
    expect(exit[0]?.transform).toBe(
      entry[Math.floor((entry.length - 1) / 2)]?.transform,
    );
    animations.slice(3).forEach((animation) => animation.finish());
    await expect(closing).resolves.toBe(true);
    motion.destroy();
  });
  it("unmount cancels an exit without invoking a stale completion", async () => {
    const { motion } = fixture();
    motion.open();
    const closing = motion.close();
    motion.destroy();
    await expect(closing).resolves.toBe(false);
  });
  it("disabling motion settles an ongoing exit immediately and never replays entry", async () => {
    const { motion, panel } = fixture();
    motion.open();
    const closing = motion.close();
    motion.setEnabled(false);
    await expect(closing).resolves.toBe(true);
    const count = panel.animate.mock.calls.length;
    motion.setEnabled(true);
    expect(panel.animate).toHaveBeenCalledTimes(count);
    motion.destroy();
  });
  it("creates no effects when animations are disabled", async () => {
    const { motion, animations } = fixture(false);
    motion.open();
    await expect(motion.close()).resolves.toBe(true);
    expect(animations).toEqual([]);
  });
  it("uses a short fade/translation when the opener is unavailable", async () => {
    const { motion, animations, panel } = fixture(true, null);
    motion.open();
    expect(panel.animate.mock.calls[0]![1].duration).toBe(220);
    animations.forEach((animation) => animation.finish());
    await flush();
    const closing = motion.close(null);
    expect(panel.animate.mock.calls[1]![1].duration).toBe(150);
    animations.slice(3).forEach((animation) => animation.finish());
    await closing;
    motion.destroy();
  });
  it("cancels a pending capture before exit so a stream arriving during exit is discarded", async () => {
    const { motion, animations } = fixture();
    motion.open();
    let deliver!: (stream: MediaStream) => void;
    const track = {
      readyState: "live",
      stop: vi.fn(),
      removeEventListener: vi.fn(),
    };
    const stream = { getTracks: () => [track] } as unknown as MediaStream;
    const capture = new CaptureSession({
      getDisplayMedia: () =>
        new Promise((resolve) => {
          deliver = resolve;
        }),
    });
    const starting = capture.start(
      { id: "screen", name: "Tela", thumbnail: "", type: "screen" },
      { mode: "none", apps: [] },
    );
    await flush();
    const close = motion.close(null, () => {
      if (capture.getSnapshot().pending) capture.cancelPending();
    });
    expect(capture.getSnapshot().pending).toBe(false);
    deliver(stream);
    await expect(starting).resolves.toBe(false);
    expect(track.stop).toHaveBeenCalledOnce();
    expect(capture.getSnapshot().stream).toBeNull();
    animations.slice(3).forEach((animation) => animation.finish());
    await close;
    motion.destroy();
  });
  it("keeps a successfully started stream active when the picker closes", async () => {
    const { motion, animations } = fixture();
    motion.open();
    const track = {
      readyState: "live",
      stop: vi.fn(),
      removeEventListener: vi.fn(),
      addEventListener: vi.fn(),
    };
    const stream = {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream;
    const capture = new CaptureSession({ getDisplayMedia: async () => stream });
    await expect(
      capture.start(
        { id: "screen", name: "Tela", thumbnail: "", type: "screen" },
        { mode: "none", apps: [] },
      ),
    ).resolves.toBe(true);
    const close = motion.close(null, () => {
      if (capture.getSnapshot().pending) capture.cancelPending();
    });
    animations.slice(3).forEach((animation) => animation.finish());
    await close;
    expect(capture.getSnapshot().stream).toBe(stream);
    expect(track.stop).not.toHaveBeenCalled();
    motion.destroy();
    capture.stop();
  });
});
