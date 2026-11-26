import { describe, expect, it, vi } from "vitest";
import { createPlaybackStore } from "./playback";
import { attachAudioSurface } from "./AudioSurface";
describe("shared playback across rooms and mini player", () => {
  it("keeps each source's volume/mute independent and preserves it when visibility changes", () => {
    const store = createPlaybackStore(),
      listener = vi.fn();
    store.subscribe(listener);
    expect(store.getPlayback("roomA:peer:screen")).toEqual({
      muted: true,
      volume: 80,
    });
    store.setPlayback("roomA:peer:screen", { muted: false, volume: 35 });
    store.setVisible("roomA:peer:screen");
    store.setPlayback("roomB:peer:screen", { muted: false, volume: 65 });
    store.setVisible("roomB:peer:screen");
    expect(store.getPlayback("roomA:peer:screen")).toEqual({
      muted: false,
      volume: 35,
    });
    expect(store.getPlayback("roomB:peer:screen")).toEqual({
      muted: false,
      volume: 65,
    });
    store.setVisible(null);
    expect(store.getSnapshot().visibleId).toBeNull();
    expect(store.getPlayback("roomB:peer:screen").muted).toBe(false);
    const before = listener.mock.calls.length;
    store.setVisible(null);
    store.setPlayback("roomB:peer:screen", { volume: 65 });
    expect(listener).toHaveBeenCalledTimes(before);
  });
  it("bounds playback volume without corrupting a saved setting", () => {
    const store = createPlaybackStore();
    store.setPlayback("source", { volume: 1000 });
    expect(store.getPlayback("source").volume).toBe(200);
    store.setPlayback("source", { volume: -8 });
    expect(store.getPlayback("source").volume).toBe(0);
    store.setPlayback("source", { volume: NaN });
    expect(store.getPlayback("source").volume).toBe(0);
  });
  it("attaches audio-only tracks and releases the element without stopping the shared source", () => {
    const audioTrack = { kind: "audio", stop: vi.fn(), clone: vi.fn() },
      videoTrack = { kind: "video", stop: vi.fn(), clone: vi.fn() };
    const source = {
      getAudioTracks: () => [audioTrack],
      getTracks: () => [audioTrack, videoTrack],
    } as unknown as MediaStream;
    const output = {} as MediaStream,
      factory = vi.fn(() => output),
      element = {
        srcObject: null,
        play: vi.fn().mockResolvedValue(undefined),
        muted: false,
        volume: 1,
      } as unknown as HTMLAudioElement;
    const detach = attachAudioSurface(element, source, factory);
    expect(factory).toHaveBeenCalledExactlyOnceWith([audioTrack]);
    expect(element.srcObject).toBe(output);
    detach();
    expect(element.srcObject).toBeNull();
    expect(audioTrack.stop).not.toHaveBeenCalled();
    expect(audioTrack.clone).not.toHaveBeenCalled();
    expect(videoTrack.stop).not.toHaveBeenCalled();
  });
  it("follows audio tracks arriving after video without cloning them", () => {
    let tracks: MediaStreamTrack[] = [];
    const source = Object.assign(new EventTarget(), {
      getAudioTracks: () => tracks,
    }) as unknown as MediaStream;
    let outputTracks: MediaStreamTrack[] = [];
    const output = {
      getTracks: () => outputTracks,
      addTrack: (track: MediaStreamTrack) => {
        outputTracks.push(track);
      },
      removeTrack: (track: MediaStreamTrack) => {
        outputTracks = outputTracks.filter((value) => value !== track);
      },
    } as unknown as MediaStream;
    const element = {
      srcObject: null,
      play: vi.fn().mockResolvedValue(undefined),
    } as unknown as HTMLAudioElement;
    const detach = attachAudioSurface(element, source, () => output);
    const added = {
      kind: "audio",
      stop: vi.fn(),
    } as unknown as MediaStreamTrack;
    tracks = [added];
    source.dispatchEvent(new Event("addtrack"));
    expect(outputTracks).toEqual([added]);
    tracks = [];
    source.dispatchEvent(new Event("removetrack"));
    expect(outputTracks).toEqual([]);
    detach();
    tracks = [added];
    source.dispatchEvent(new Event("addtrack"));
    expect(outputTracks).toEqual([]);
  });
});
