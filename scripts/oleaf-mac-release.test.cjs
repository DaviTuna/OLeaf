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
