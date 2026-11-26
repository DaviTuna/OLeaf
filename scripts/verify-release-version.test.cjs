const {test}=require('node:test'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),path=require('node:path');
const root=path.resolve(__dirname,'..'),version=require('../package.json').version;
function verify(type,ref,args=[]) {
  return spawnSync(process.execPath,['scripts/verify-release-version.mjs',...args],{cwd:root,env:{...process.env,GITHUB_REF_TYPE:type,GITHUB_REF_NAME:ref},encoding:'utf8'});
}
test('manual builds validate the explicit app version instead of treating the branch name as a release tag',()=>{
  const result=verify('branch','main',['v'+version]);
  assert.equal(result.status,0,result.stderr);
});
test('manual current-version checks compare all component manifests',()=>{
  const result=verify('branch','main',['--current']);
  assert.equal(result.status,0,result.stderr);
});
test('tagged releases still validate the actual tag and cannot override a mismatch using an argument',()=>{
  const result=verify('tag','v0.0.0',['v'+version]);
  assert.notEqual(result.status,0);
});
test('matching tagged releases need no explicit version argument',()=>{
  const result=verify('tag','v'+version);
  assert.equal(result.status,0,result.stderr);
});
