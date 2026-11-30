'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {macInstallerConfiguration, assertMacHost, validateMacApplication} = require('./oleaf-mac-release.cjs');
const root=path.resolve(__dirname,'..');
test('Mac packaging targets only native Apple Silicon and includes privacy descriptions',()=>{
  const config=macInstallerConfiguration(root,{output:'/owned/output',application:'/owned/app',signed:false});
  assert.equal(config.extraMetadata.main,'preview.cjs');
  assert.equal(config.asar,false);
  assert.equal(config.mac.minimumSystemVersion,'14.2');
  assert.equal(config.mac.identity,null);
  assert.equal(config.mac.hardenedRuntime,false);
  assert.deepEqual(config.mac.target,[{target:'dir',arch:['arm64']}]);
  for(const key of ['NSCameraUsageDescription','NSAudioCaptureUsageDescription','NSScreenCaptureUsageDescription','NSLocalNetworkUsageDescription'])
    assert.ok(config.mac.extendInfo[key]);
  assert.equal(config.publish,null);
});
test('a signed release requires signing and notarization instead of silently producing a development build',()=>{
  const config=macInstallerConfiguration(root,{output:'/owned/output',application:'/owned/app',signed:true});
  assert.equal(config.forceCodeSigning,true);
  assert.equal(config.mac.hardenedRuntime,true);
  assert.equal(config.mac.notarize,true);
  assert.notEqual(config.mac.identity,null);
  assert.match(fs.readFileSync(config.mac.entitlements,'utf8'),/<key>com\.apple\.security\.device\.camera<\/key>\s*<true\s*\/>/);
});
test('Mac packaging keeps source separate and excludes a legacy connection profile',()=>{
  const config=macInstallerConfiguration(root,{
    output:'/owned/output',application:'/owned/app',source:'/owned/source',
    connectionProfile:'/owned/private/oleaf-connection.json',
  });
  assert.deepEqual(config.extraResources,[]);
});
test('the manual Mac workflow builds a direct DMG on a standard Apple Silicon runner',()=>{
  const workflow=fs.readFileSync(path.join(root,'.github/workflows/macos.yml'),'utf8');
  assert.match(workflow,/runs-on:\s*macos-15\b/);
  assert.match(workflow,/run:\s*node scripts\/package-oleaf-mac\.cjs\s*\n/);
  assert.doesNotMatch(workflow,/\b(?:OLEAF_CONNECTION_PROFILE|OLEAF_ARTIFACT_PASSWORD|CSC_LINK)\b|\.dmg\.enc/);
});
test('does not label Windows cross-assembly as a successful Mac build',()=>{
  assert.throws(()=>assertMacHost('win32','x64'),/macOS/);
  assert.throws(()=>assertMacHost('darwin','x64'),/arm64/);
  assert.doesNotThrow(()=>assertMacHost('darwin','arm64'));
});
test('rejects incomplete app bundles before signing or distributing them',()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-mac-test-'));
  try {assert.throws(()=>validateMacApplication(path.join(temp,'OLeaf.app'),'0.4.5'),/ausente|incompleto/);}
  finally {fs.rmSync(temp,{recursive:true,force:true});}
});
test('rejects a packaged legacy connection profile before distributing the app',t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-mac-test-'));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const bundle=path.join(temp,'OLeaf.app');
  const resources=path.join(bundle,'Contents','Resources');
  fs.mkdirSync(resources,{recursive:true});
  fs.writeFileSync(path.join(resources,'oleaf-connection.json'),JSON.stringify({
    signalUrl:'wss://example.test/signal',accessKey:'a'.repeat(48),
  }));
  assert.throws(()=>validateMacApplication(bundle,'0.5.0'),/privad.*oleaf-connection/i);
});
test('rejects a bundle with the separate source tree embedded in Resources',t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-mac-test-'));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const bundle=path.join(temp,'OLeaf.app');
  fs.mkdirSync(path.join(bundle,'Contents/Resources/Codigo-fonte'),{recursive:true});
  assert.throws(()=>validateMacApplication(bundle,'1.0.3'),/fonte.*separad/i);
});
