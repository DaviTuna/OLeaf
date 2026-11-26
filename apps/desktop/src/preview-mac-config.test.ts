import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
const { readStartupPilotConfig } = createRequire(import.meta.url)("../preview-config.cjs");
describe("Mac packaged connection profile",()=>{
  it("loads the developer-provisioned profile from Contents/Resources without recipient configuration",()=>{
    const temp=mkdtempSync(path.join(tmpdir(),"oleaf-mac-config-"));
    try {
      const appDirectory=path.join(temp,"OLeaf.app/Contents/Resources/app");
      mkdirSync(appDirectory,{recursive:true});
      const profile={signalUrl:"wss://example.test/signal",accessKey:"a".repeat(32)};
      writeFileSync(path.join(appDirectory,"../oleaf-connection.json"),JSON.stringify(profile));
      expect(readStartupPilotConfig({appDirectory,portable:true,platform:"darwin",env:{}})).toEqual(profile);
      expect(readStartupPilotConfig({appDirectory,portable:true,platform:"win32",env:{}})).toBeNull();
    } finally {rmSync(temp,{recursive:true,force:true});}
  });
});
