import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";
const { nativeWindowOptions, updateWindowAppearance, applicationMenu } = createRequire(import.meta.url)("../preview-platform.cjs");
describe("native desktop platform integration", () => {
  it("keeps Windows overlays but uses native Mac window controls", () => {
    const overlay={color:"#111111",symbolColor:"#eeeeee",height:38};
    expect(nativeWindowOptions("win32",overlay)).toEqual({titleBarStyle:"hidden",titleBarOverlay:overlay});
    expect(nativeWindowOptions("darwin",overlay)).toEqual({titleBarStyle:"default"});
    const window={setTitleBarOverlay:vi.fn(),setBackgroundColor:vi.fn()};
    updateWindowAppearance(window,overlay,"darwin");
    expect(window.setTitleBarOverlay).not.toHaveBeenCalled();
    expect(window.setBackgroundColor).toHaveBeenCalledWith("#111111");
    updateWindowAppearance(window,overlay,"win32");
    expect(window.setTitleBarOverlay).toHaveBeenCalledWith(overlay);
  });
  it("provides standard Mac quit, copy, paste and window commands", () => {
    expect(applicationMenu("win32")).toBeNull();
    expect(applicationMenu("darwin").map((menu:any)=>menu.role)).toEqual(["appMenu","editMenu","windowMenu"]);
  });
});
