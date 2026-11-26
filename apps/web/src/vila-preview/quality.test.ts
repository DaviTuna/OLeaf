import { describe, it, expect } from "vitest";
import {
  normalizeQuality,
  qualityConstraints,
  senderQuality,
  qualityProfiles,
} from "./quality";
describe("OLeaf quality settings", () => {
  it("applies 4K60 and 50Mbps to capture AND sender without hidden limits", () => {
    const value = normalizeQuality({
      resolution: 2160,
      fps: 60,
      bitrate: 50,
      mode: "custom",
      priority: "detail",
    });
    expect(qualityConstraints(value)).toMatchObject({
      width: { ideal: 3840 },
      height: { ideal: 2160 },
      frameRate: { max: 60 },
    });
    expect(senderQuality(value)).toMatchObject({
      maxBitrate: 50_000_000,
      maxFramerate: 60,
      targetWidth: 3840,
      targetHeight: 2160,
      degradationPreference: "balanced",
    });
  });
  it("normalizes invalid settings and exposes all nine real profiles", () => {
    expect(
      normalizeQuality({ resolution: 999, fps: 999, bitrate: Infinity }),
    ).toMatchObject({ resolution: 720, fps: 30, bitrate: 4 });
    expect(qualityProfiles).toHaveLength(9);
    expect(normalizeQuality({ bitrate: 0 }).bitrate).toBe(1);
    expect(normalizeQuality({ bitrate: 100 }).bitrate).toBe(50);
  });
  it("ignores saved priority modes and supports a real 120 FPS ceiling", () => {
    const value = normalizeQuality({ priority: "motion", fps: 120 });
    expect(value.priority).toBe("balanced");
    expect(qualityConstraints(value).frameRate).toEqual({ ideal: 120, max: 120 });
    expect(senderQuality(value)).toMatchObject({ maxFramerate: 120, degradationPreference: "balanced" });
  });
});
