import type { VideoPublicationOptions } from "@risk/rtc";
export type Quality = {
  resolution: number;
  fps: number;
  bitrate: number;
  mode: "auto" | "custom";
  priority: "balanced" | "detail" | "motion";
};
export const defaultQuality: Quality = {
  resolution: 720,
  fps: 30,
  bitrate: 4,
  mode: "auto",
  priority: "balanced",
};
export const resolutions = [
  { height: 480, width: 854, label: "480p" },
  { height: 720, width: 1280, label: "720p" },
  { height: 1080, width: 1920, label: "1080p" },
  { height: 1440, width: 2560, label: "1440p" },
  { height: 2160, width: 3840, label: "4K" },
];
export const qualityProfiles = [
  ["Econômico", 480, 30, 2],
  ["Padrão", 720, 30, 4],
  ["HD fluido", 720, 60, 6],
  ["Full HD", 1080, 30, 8],
  ["Full HD fluido", 1080, 60, 12],
  ["QHD", 1440, 30, 16],
  ["QHD fluido", 1440, 60, 24],
  ["4K", 2160, 30, 30],
  ["4K fluido", 2160, 60, 50],
] as const;
export function normalizeQuality(value: Partial<Quality> = {}): Quality {
  return {
    resolution: resolutions.some((r) => r.height === value.resolution)
      ? value.resolution!
      : 720,
    fps: [15, 30, 60, 120].includes(value.fps ?? 0) ? value.fps! : 30,
    bitrate: Number.isFinite(value.bitrate)
      ? Math.max(1, Math.min(50, Math.round(value.bitrate!)))
      : 4,
    mode: value.mode === "custom" ? "custom" : "auto",
    priority: "balanced",
  };
}
export function qualityConstraints(value: Quality): MediaTrackConstraints {
  const q = normalizeQuality(value),
    size = resolutions.find((r) => r.height === q.resolution)!;
  return {
    width: { ideal: size.width, max: size.width },
    height: { ideal: size.height, max: size.height },
    frameRate: { ideal: q.fps, max: q.fps },
  };
}
export function senderQuality(value: Quality): VideoPublicationOptions {
  const q = normalizeQuality(value),
    size = resolutions.find((r) => r.height === q.resolution)!;
  return {
    source: "screen",
    maxBitrate: q.bitrate * 1_000_000,
    maxFramerate: q.fps,
    targetWidth: size.width,
    targetHeight: size.height,
    degradationPreference: "balanced",
  };
}
export function loadQuality(): Quality {
  try {
    return normalizeQuality(
      JSON.parse(localStorage.getItem("oleaf.quality.v1") ?? "{}"),
    );
  } catch {
    return { ...defaultQuality };
  }
}
export function saveQuality(value: Quality) {
  try {
    localStorage.setItem(
      "oleaf.quality.v1",
      JSON.stringify(normalizeQuality(value)),
    );
  } catch {
    /* session settings still work */
  }
}
