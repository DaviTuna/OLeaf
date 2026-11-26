import { describe, expect, it } from "vitest";
import { PcmQueue } from "./pcm-player.worklet.js";
describe("bounded native audio playback", () => {
  it("preserves stereo samples and outputs silence on underrun", () => {
    const queue = new PcmQueue(48000, 100, 1);
    queue.push(new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]));
    const left = new Float32Array(5), right = new Float32Array(5); queue.read(left, right);
    expect(left[0]).toBeCloseTo(0.1); expect(right[0]).toBeCloseTo(0.2);
    expect(left[1]).toBeCloseTo(0.3); expect(right[1]).toBeCloseTo(0.4);
    expect(left[4]).toBe(0);
  });
  it("bounds a paused renderer's backlog and ignores invalid floats", () => {
    const queue = new PcmQueue(48000, 100, 1);
    queue.push(new Float32Array(100000).fill(Number.NaN));
    expect(queue.bufferedFrames).toBeLessThanOrEqual(100);
    const left = new Float32Array(4), right = new Float32Array(4); queue.read(left, right);
    expect([...left, ...right].every(Number.isFinite)).toBe(true);
  });
  it("resamples the fixed native stream to the actual audio context rate", () => {
    const queue = new PcmQueue(24000, 100, 1);
    queue.push(new Float32Array([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]));
    const left = new Float32Array(2), right = new Float32Array(2); queue.read(left, right);
    expect([...left]).toEqual([0, 2]); expect([...right]).toEqual([0, 2]);
  });
});
