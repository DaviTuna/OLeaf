// Accent algorithm adapted from Vila / BV Task Assist (MIT). See VILA_ATTRIBUTION.md.
import {firstUseComplete} from "./first-use";
export type Theme = "dark" | "ultra" | "light" | "secret";
export type ResolvedTheme = Theme;
export const environments = [
  {id:"forest", label:"Floresta", color:"Verde", accent:null},
  {id:"sea", label:"Mar", color:"Azul", accent:"#5895F8"},
  {id:"reef", label:"Subaquático", color:"Turquesa", accent:"#24C2B8"},
  {id:"desert", label:"Deserto", color:"Laranja", accent:"#F6A567"},
  {id:"volcano", label:"Vulcânico", color:"Vermelho", accent:"#F0525A"},
  {id:"enchanted", label:"Floresta encantada", color:"Roxo", accent:"#A681F8"},
  {id:"candy", label:"Reino Doce", color:"Rosa", accent:"#F48AC5"},
  {id:"space", label:"Espaço", color:"Preto", accent:"#000000"},
] as const;
export type Environment = typeof environments[number]["id"];
export type Preferences = {
  theme: Theme;
  environment: Environment;
  secretUnlocked: boolean;
  secretVariant: "grove" | "flat";
  accent: string | null;
  animations: boolean;
  sounds: boolean;
  showStats?: boolean;
  showSelfPreview?: boolean;
};
export const preferenceKey = "vila.communication.preview.preferences.v1";
export const defaultPreferences: Preferences = {
  theme: "dark",
  environment: "forest",
  secretUnlocked: false,
  secretVariant: "grove",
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
  const secretUnlocked = p.secretUnlocked === true;
  const accent = normalizeHex(p.accent);
  const savedEnvironment = environments.find(env => env.id === p.environment);
  // Black was never a preset before environments were introduced.
  const legacyEnvironment = environments.find(env => env.id !== "space" && env.accent === accent);
  return {
    theme:
      p.theme === "light" || p.theme === "ultra" || (p.theme === "secret" && secretUnlocked)
        ? p.theme
        : "dark",
    secretUnlocked,
    secretVariant: secretUnlocked && p.secretVariant === "flat" ? "flat" : "grove",
    environment: savedEnvironment?.id ?? legacyEnvironment?.id ?? "forest",
    sounds: typeof p.sounds === "boolean" ? p.sounds : true,
    showStats: p.showStats === true,
    showSelfPreview: p.showSelfPreview !== false,
    accent,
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
export function loadStartupPreferences(storage:Pick<Storage,"getItem">):Preferences {
  const saved=loadPreferences(storage);
  return firstUseComplete(storage)?saved:{...saved,theme:"dark",environment:"forest",accent:null};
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
  if (theme !== "light") theme = "dark";
  const base =
    normalizeHex(choice) ?? (theme === "dark" ? "#7ED491" : "#257A44");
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

export function selectEnvironment(preferences: Preferences, id: Environment): Preferences {
  const environment = environments.find(env => env.id === id)!;
  return { ...preferences, theme:"dark", environment:id, accent:environment.accent };
}

export function selectTheme(preferences: Preferences, theme: Theme): Preferences {
  if (theme === "secret") {
    if (!preferences.secretUnlocked) return preferences;
    if (preferences.theme === "secret") {
      return { ...preferences, secretVariant: preferences.secretVariant === "grove" ? "flat" : "grove" };
    }
  }
  return { ...preferences, theme };
}

export function unlockSecret(preferences: Preferences): Preferences {
  return { ...preferences, theme:"secret", secretUnlocked:true };
}

export function getAppearance(preferences: Preferences, accentOverride?: string | null) {
  const theme = preferences.theme;
  if (theme === "secret" && preferences.secretUnlocked) return makeAccentPalette("#EBC469", "dark");
  const accent = accentOverride === undefined ? preferences.accent : accentOverride;
  const silver = theme === "dark" && preferences.environment === "space" && accent === "#000000";
  return makeAccentPalette(silver ? "#BEC9E3" : accent, theme);
}

export function applyAppearance(preferences: Preferences, accentOverride?: string | null): Theme {
  const root = document.documentElement;
  const theme = preferences.theme === "secret" && !preferences.secretUnlocked ? "dark" : preferences.theme;
  const changed = root.dataset.theme !== theme || root.dataset.environment !== preferences.environment ||
    root.dataset.secretVariant !== preferences.secretVariant;
  if (changed && root.dataset.environment) {
    if (preferences.animations && !document.hidden && document.hasFocus()) {
      root.dataset.sceneTransition = root.dataset.sceneTransition === "a" ? "b" : "a";
    } else delete root.dataset.sceneTransition;
  }
  root.dataset.theme = theme;
  root.dataset.environment = preferences.environment;
  root.dataset.secretVariant = preferences.secretVariant;
  const palette = getAppearance(preferences, accentOverride);
  for (const [key, value] of Object.entries({
    "--gold": palette.color, "--gold-hover": palette.hover, "--gold-soft": palette.soft,
    "--gold-line": palette.line, "--on-gold": palette.ink,
  })) root.style.setProperty(key, value);
  return theme;
}
