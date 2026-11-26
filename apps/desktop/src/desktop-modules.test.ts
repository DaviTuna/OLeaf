import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

describe("fronteiras do processo Electron", () => {
  it("mantém main.ts como composition root", async () => {
    const main = await readFile(fileURLToPath(new URL("./main.ts", import.meta.url)), "utf8");
    expect(main).not.toMatch(/desktopCapturer|protocol\.handle|new BrowserWindow|spawn\(/);
    expect(main).toContain("new DesktopBackendManager");
    expect(main).toContain("new ScreenCaptureController");
    expect(main).toContain("createMainWindow");
  });

  it("empacota a entrada OLeaf atual e seus módulos desktop", async () => {
    const manifest = JSON.parse(await readFile(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8")) as {
      main: string;
      build?: { files?: string[]; productName?: string };
    };
    expect(manifest.main).toBe("preview.cjs");
    expect(manifest.build?.productName).toBe("OLeaf");
    expect(manifest.build?.files).toEqual(expect.arrayContaining([
      "preview*.cjs", "tray-preload.cjs", "tray-renderer.js", "tray.html",
    ]));
    for (const name of ["preview.cjs", "preview-direct.cjs", "preview-direct-ipc.cjs", "preview-audio.cjs", "preview-preload.cjs"])
      expect((await readFile(fileURLToPath(new URL("../" + name, import.meta.url)), "utf8")).length).toBeGreaterThan(0);
  });
});
