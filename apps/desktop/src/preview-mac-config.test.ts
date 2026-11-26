import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
const { readStartupPilotConfig } = createRequire(import.meta.url)("../preview-config.cjs");
describe("packaged connection defaults",()=>{
  it.each(["win32", "darwin"])("starts in direct mode on %s even with a legacy profile",platform=>{
    const temp=mkdtempSync(path.join(tmpdir(),"oleaf-packaged-config-"));
    try {
      const appDirectory=platform==="darwin"
        ? path.join(temp,"OLeaf.app","Contents","Resources","app")
        : path.join(temp,"resources","app");
      mkdirSync(appDirectory,{recursive:true});
      const profile={signalUrl:"wss://example.test/signal",accessKey:"a".repeat(32)};
      const legacyFile=path.resolve(appDirectory,platform==="darwin"?"../oleaf-connection.json":"../../oleaf-connection.json");
      writeFileSync(legacyFile,JSON.stringify(profile));
      const startup={appDirectory,portable:true,platform};
      expect(readStartupPilotConfig({...startup,env:{}})).toBeNull();
      expect(readStartupPilotConfig({...startup,env:{OLEAF_TEST_CONFIG:legacyFile}})).toBeNull();
      writeFileSync(legacyFile,"invalid JSON");
      expect(readStartupPilotConfig({...startup,env:{}})).toBeNull();
    } finally {rmSync(temp,{recursive:true,force:true});}
  });
});
