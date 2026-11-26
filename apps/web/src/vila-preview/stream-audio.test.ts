import { describe, it, expect, vi } from "vitest";
import { connectStreamAudio } from "./stream-audio";
describe("amplified received stream", () => {
  it("uses one output with 2x gain, follows late tracks and never stops shared tracks", () => {
    const track = { stop: vi.fn() } as unknown as MediaStreamTrack;
    let tracks: MediaStreamTrack[] = [];
    const stream = Object.assign(new EventTarget(), { getAudioTracks: () => tracks }) as MediaStream;
    const input = { connect: vi.fn(), disconnect: vi.fn() };
    const gain = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
    const context = { createGain: () => gain, createMediaStreamSource: vi.fn(() => input), destination: {} } as unknown as AudioContext;
    const route = connectStreamAudio(context, stream, list => ({ getAudioTracks: () => list }) as MediaStream);
    route.setLevel(200, false);
    tracks = [track]; stream.dispatchEvent(new Event("addtrack"));
    expect(gain.gain.value).toBe(2);
    expect(input.connect).toHaveBeenCalledOnce();
    expect(gain.connect).toHaveBeenCalledOnce();
    route.setLevel(100, false); expect(gain.gain.value).toBe(1);
    route.setLevel(200, true); expect(gain.gain.value).toBe(0);
    route.close(); expect(input.disconnect).toHaveBeenCalledOnce();
    expect(gain.disconnect).toHaveBeenCalledOnce(); expect(track.stop).not.toHaveBeenCalled();
    stream.dispatchEvent(new Event("addtrack")); expect(input.connect).toHaveBeenCalledOnce();
  });
});
