import { describe, expect, it } from "vitest";
import { defaultPreferences, loadPreferences, makeAccentPalette, normalizePreferences, savePreferences } from "./appearance";

describe("isolated preview preferences", () => {
  it("rejects corrupt or incompatible stored settings", () => {
    expect(normalizePreferences({ theme: "invalid", accent: "url(evil)", animations: "yes" })).toEqual(defaultPreferences);
    expect(loadPreferences({ getItem: () => "{broken" })).toEqual(defaultPreferences);
    expect(loadPreferences({ getItem: () => { throw new Error("denied"); } })).toEqual(defaultPreferences);
  });
  it("stores only the allowed settings and surfaces unavailable persistence", () => {
    expect(normalizePreferences({theme:"ultra"}).sounds).toBe(true);
    let saved = "";
    expect(savePreferences({ setItem: (_key, value) => { saved = value; } }, { theme: "light", accent: "#5895f8", animations: false, sounds: false })).toBe(true);
    expect(JSON.parse(saved)).toEqual({ theme: "light", accent: "#5895F8", animations: false, sounds: false, showStats: false, showSelfPreview: true });
    expect(savePreferences({ setItem: () => { throw new Error("quota"); } }, defaultPreferences)).toBe(false);
  });
  it.each(["dark", "light"] as const)("keeps even white and black custom accents readable in %s", theme => {
    for (const color of ["#FFFFFF", "#000000", "#E879F9", "#D4AF37"]) {
      const p = makeAccentPalette(color, theme);
      const luminance = (hex: string) => {
        const rgb = [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
        return rgb[0]! * .2126 + rgb[1]! * .7152 + rgb[2]! * .0722;
      };
      const ratio = (a: string, b: string) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);
      expect(ratio(p.color, p.ink)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.color, theme === "dark" ? "#1E1E22" : "#E6E3DC")).toBeGreaterThanOrEqual(4.5);
    }
  });
});
