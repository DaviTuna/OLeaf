'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {transform}=require('./mac-build-envelope.cjs');
test('configured installers can be downloaded from a public build without exposing their connection profile',async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-envelope-test-'));
  try {
    const original=path.join(temp,'original.dmg'),encrypted=path.join(temp,'build.enc'),restored=path.join(temp,'restored.dmg');
    const marker='private-client-profile-marker',data=Buffer.from(marker.repeat(1024)),password='one-time-artifact-password-'.repeat(3);
    fs.writeFileSync(original,data);
    await transform('encrypt',original,encrypted,password);
    assert.equal(fs.readFileSync(encrypted).includes(Buffer.from(marker)),false);
    await transform('decrypt',encrypted,restored,password);
    assert.deepEqual(fs.readFileSync(restored),data);
    const altered=fs.readFileSync(encrypted);altered[altered.length-1]^=1;fs.writeFileSync(encrypted,altered);
    const rejected=path.join(temp,'rejected.dmg');
    await assert.rejects(transform('decrypt',encrypted,rejected,password));
    assert.equal(fs.existsSync(rejected),false);
    assert.equal(fs.readdirSync(temp).some(name=>name.startsWith('.oleaf-envelope-')),false);
    await assert.rejects(transform('encrypt',original,path.join(temp,'weak.enc'),'short'),/senha/);
    await assert.rejects(transform('encrypt',original,encrypted,password),/existe/);
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
});
