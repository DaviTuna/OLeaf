import { describe, expect, it, vi } from "vitest";
import { defaultPreferences, loadPreferences, loadStartupPreferences, makeAccentPalette, normalizePreferences, savePreferences, getAppearance, selectTheme, selectEnvironment, unlockSecret, applyAppearance } from "./appearance";

it("starts the unfinished first experience on the approved forest without discarding other preferences",()=>{
  const legacy={theme:"ultra",accent:"#5895f8",sounds:false,animations:true,showSelfPreview:false};
  const storage={getItem:(key:string)=>key==="oleaf.first-use.v1"?null:JSON.stringify(legacy)};
  expect(loadStartupPreferences(storage)).toMatchObject({theme:"dark",environment:"forest",accent:null,sounds:false,animations:true,showSelfPreview:false});
  expect(loadPreferences(storage).theme).toBe("ultra");
});
it("preserves an explicitly selected classic theme after the first experience",()=>{
  const storage={getItem:(key:string)=>key==="oleaf.first-use.v1"?JSON.stringify({version:1,complete:true}):JSON.stringify({theme:"ultra",environment:"forest",animations:false})};
  expect(loadStartupPreferences(storage)).toMatchObject({theme:"ultra",animations:false});
});

describe("isolated preview preferences", () => {
  it("rejects corrupt or incompatible stored settings", () => {
    expect(normalizePreferences({ theme: "invalid", accent: "url(evil)", animations: "yes" })).toEqual(defaultPreferences);
    expect(loadPreferences({ getItem: () => "{broken" })).toEqual(defaultPreferences);
    expect(loadPreferences({ getItem: () => { throw new Error("denied"); } })).toEqual(defaultPreferences);
  });
  it("stores only the allowed settings and surfaces unavailable persistence", () => {
    expect(normalizePreferences({theme:"ultra"}).sounds).toBe(true);
    let saved = "";
    expect(savePreferences({ setItem: (_key, value) => { saved = value; } }, { ...defaultPreferences, theme: "light", accent: "#5895f8", animations: false, sounds: false })).toBe(true);
    expect(JSON.parse(saved)).toEqual({ ...defaultPreferences, theme: "light", accent: "#5895F8", animations: false, sounds: false });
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

it("migrates Sistema and old preset colors, keeping opaque custom accents on the forest", () => {
  expect(normalizePreferences({theme:"system",accent:"#5895f8",sounds:false})).toMatchObject({
    theme:"dark", environment:"sea", accent:"#5895F8", sounds:false, secretUnlocked:false,
  });
  expect(normalizePreferences({theme:"dark",accent:"#6074AC"})).toMatchObject({
    environment:"forest", accent:"#6074AC",
  });
});

it("keeps custom accents independent of the saved wallpaper", () => {
  const sea = selectEnvironment(defaultPreferences,"sea");
  const custom = normalizePreferences({...sea, accent:"#A681F8"});
  expect(custom.environment).toBe("sea");
  expect(getAppearance(custom).color).toBe("#A681F8");
  expect(getAppearance(custom, "#FAFAFA").color).toBe("#FAFAFA");
});

it("guards the secret until unlocked and restores its last variant", () => {
  expect(normalizePreferences({ theme:"secret", secretUnlocked:"true" }).theme).toBe("dark");
  const space=selectEnvironment(defaultPreferences,"space");
  expect(selectTheme(space,"secret")).toEqual(space);
  const grove=unlockSecret(space);
  expect(grove).toMatchObject({theme:"secret",secretUnlocked:true,secretVariant:"grove",environment:"space"});
  expect(getAppearance(grove).color).toBe("#EBC469");
  const flat=selectTheme(grove,"secret");
  expect(flat.secretVariant).toBe("flat");
  const restored=normalizePreferences(JSON.parse(JSON.stringify(selectTheme(flat,"light"))));
  expect(selectTheme(restored,"secret")).toMatchObject({theme:"secret",secretVariant:"flat"});
  expect(selectTheme(flat,"secret").secretVariant).toBe("grove");
});

it("transitions scenery only when changing an already displayed scene in a focused window", () => {
  const root = { dataset:{} as Record<string,string>, style:{setProperty:vi.fn()} };
  const page = {documentElement:root, hidden:false, hasFocus:() => true};
  vi.stubGlobal("document",page);
  try {
    applyAppearance(defaultPreferences);
    expect(root.dataset.sceneTransition).toBeUndefined();
    const sea = selectEnvironment(defaultPreferences,"sea");
    applyAppearance(sea);
    const transition = root.dataset.sceneTransition;
    expect(transition).toBeDefined();
    applyAppearance(sea,"#ffeecc");
    expect(root.dataset.sceneTransition).toBe(transition);
    page.hidden=true;
    applyAppearance(selectTheme(sea,"ultra"));
    expect(root.dataset.sceneTransition).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
  }
});
