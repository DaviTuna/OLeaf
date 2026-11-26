// Accent algorithm adapted from Vila / BV Task Assist (MIT). See VILA_ATTRIBUTION.md.
export type Theme = "dark" | "ultra" | "light" | "system";
export type ResolvedTheme = Exclude<Theme, "system">;
export type Preferences = {
  theme: Theme;
  accent: string | null;
  animations: boolean;
  sounds: boolean;
  showStats?: boolean;
  showSelfPreview?: boolean;
};
export const preferenceKey = "vila.communication.preview.preferences.v1";
export const defaultPreferences: Preferences = {
  theme: "dark",
  accent: null,
  animations: true,
  sounds: true,
  showStats: false,
  showSelfPreview: true,
};
export function normalizeHex(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const hex = value.trim().replace(/^#/, "");
  if (/^[a-f\d]{3}$/i.test(hex))
    return (
      "#" +
      [...hex]
        .map((c) => c + c)
        .join("")
        .toUpperCase()
    );
  return /^[a-f\d]{6}$/i.test(hex) ? "#" + hex.toUpperCase() : null;
}
export function normalizePreferences(value: unknown): Preferences {
  if (!value || typeof value !== "object") return { ...defaultPreferences };
  const p = value as Record<string, unknown>;
  return {
    theme:
      p.theme === "light" || p.theme === "system" || p.theme === "ultra"
        ? p.theme
        : "dark",
    sounds: typeof p.sounds === "boolean" ? p.sounds : true,
    showStats: p.showStats === true,
    showSelfPreview: p.showSelfPreview !== false,
    accent: normalizeHex(p.accent),
    animations: typeof p.animations === "boolean" ? p.animations : true,
  };
}
export function loadPreferences(
  storage: Pick<Storage, "getItem">,
): Preferences {
  try {
    return normalizePreferences(
      JSON.parse(storage.getItem(preferenceKey) ?? "null"),
    );
  } catch {
    return { ...defaultPreferences };
  }
}
export function savePreferences(
  storage: Pick<Storage, "setItem">,
  preferences: Preferences,
): boolean {
  try {
    storage.setItem(
      preferenceKey,
      JSON.stringify(normalizePreferences(preferences)),
    );
    return true;
  } catch {
    return false;
  }
}
function rgb(hex: string) {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
}
function luminance(hex: string): number {
  const c = rgb(hex).map((v) => {
    const n = v / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722;
}
function contrast(a: string, b: string) {
  return (
    (Math.max(luminance(a), luminance(b)) + 0.05) /
    (Math.min(luminance(a), luminance(b)) + 0.05)
  );
}
function mix(a: string, b: string, t: number): string {
  const next = rgb(b);
  return (
    "#" +
    rgb(a)
      .map((v, i) =>
        Math.round(v + (next[i]! - v) * t)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
      .toUpperCase()
  );
}
export function makeAccentPalette(choice: string | null, theme: ResolvedTheme) {
  if (theme === "ultra") theme = "dark";
  const base =
    normalizeHex(choice) ?? (theme === "dark" ? "#F0525A" : "#B92336");
  const surface = theme === "dark" ? "#1E1E22" : "#E6E3DC";
  const edge = theme === "dark" ? "#FFFFFF" : "#000000";
  let color = base;
  if (contrast(base, surface) < 4.5) {
    let low = 0,
      high = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (low + high) / 2;
      if (contrast(mix(base, edge, mid), surface) >= 4.5) high = mid;
      else low = mid;
    }
    color = mix(base, edge, high);
  }
  const preferredInk = theme === "dark" ? "#141414" : "#FFFFFF";
  const ink = contrast(color, preferredInk) >= 4.5 ? preferredInk : "#000000";
  const hoverCandidate = mix(color, edge, 0.13);
  const hover = contrast(hoverCandidate, ink) >= 4.5 ? hoverCandidate : color;
  return {
    color,
    hover,
    ink,
    soft: color + (theme === "dark" ? "1F" : "1A"),
    line: color + "59",
  };
}
