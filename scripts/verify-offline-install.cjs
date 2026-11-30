'use strict';
// Exercises the real Setup only in a freshly owned test root. Never targets the live install/profile.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {spawn,spawnSync}=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),setup=path.resolve(process.argv[2]),output=path.resolve(process.argv[3]);
const owned=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-offline-acceptance-'));fs.writeFileSync(path.join(owned,'OWNED.json'),JSON.stringify({purpose:'OLeaf installer acceptance',root:owned}));
const version=require('./oleaf-release.cjs').releaseVersion(root);
const target=path.join(owned,'app'),report=path.join(owned,'result.json'),checks=[];
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function check(value,name){assert.ok(value,name);checks.push(name);console.log('PASS '+name);}
function execute(exe,args){const started=Date.now();const r=spawnSync(exe,args,{windowsHide:true,encoding:'utf8',timeout:60000});if(r.error)throw r.error;return {exit:r.status,elapsed:Date.now()-started};}
function install(exe=setup,dir=target){try{fs.unlinkSync(report)}catch{}return execute(exe,['/quiet','/target',dir,'/no-register','/no-shortcuts','/report',report]);}
async function wait(test){for(let i=0;i<150;i++){if(test())return;await pause(80)}throw Error('Timed out waiting for owned child');}
(async()=>{
 check(install().exit===0,'clean offline install through final executable');
 const manifest=JSON.parse(fs.readFileSync(path.join(target,'.oleaf-install.json'),'utf8'));
 for(const [name,file]of Object.entries(manifest.Files))assert.equal(hash(path.join(target,name)),file.Hash,name);
 check(manifest.Version===version&&Object.keys(manifest.Files).length>80,'all installed files match authenticated metadata');
 check(!fs.existsSync(path.join(target,'Codigo-fonte')),'project source excluded from installed payload');
 fs.writeFileSync(path.join(target,'personal-note.txt'),'preserve this file');const appHash=hash(path.join(target,'OLeaf.exe'));
 const profile=path.join(owned,'separate-profile');fs.mkdirSync(profile);fs.writeFileSync(path.join(profile,'rooms.json'),'saved rooms');
 check(install().exit===0&&fs.readFileSync(path.join(target,'personal-note.txt'),'utf8')==='preserve this file','same-version reinstall preserves personal files');
 const testProfile=path.join(owned,'electron-profile');const env={...process.env,OLEAF_TEST_HEADLESS:'1',OLEAF_TEST_PROFILE:testProfile};delete env.ELECTRON_RUN_AS_NODE;
 const app=spawn(path.join(target,'OLeaf.exe'),['--mute-audio','--remote-debugging-port=0'],{env,windowsHide:true,stdio:'ignore'});let appEnded=false;app.once('exit',()=>appEnded=true);
 try{await wait(()=>fs.existsSync(path.join(testProfile,'DevToolsActivePort')));check(install().exit!==0&&hash(path.join(target,'OLeaf.exe'))===appHash,'running target refuses update without stopping app');check(!appEnded,'installer never terminates the running app');}
 finally{try{const port=Number(fs.readFileSync(path.join(testProfile,'DevToolsActivePort'),'utf8').split('\n')[0]),info=await fetch('http://127.0.0.1:'+port+'/json/version').then(r=>r.json()),WS=require('ws'),sock=new WS(info.webSocketDebuggerUrl);await new Promise(r=>sock.once('open',r));sock.send(JSON.stringify({id:1,method:'Browser.close'}));await wait(()=>appEnded);sock.close();}catch{if(!appEnded)app.kill();await pause(350);}}
 for(const [baselineIndex,candidate]of process.argv.slice(4).entries()){
  const baseline=path.resolve(candidate),upgrade=path.join(owned,'upgrade-'+baselineIndex);const previousVersion=JSON.parse(fs.readFileSync(path.join(baseline,'resources/app/package.json'),'utf8')).version;const previous=require('./oleaf-release.cjs').validateStaging(baseline,previousVersion);fs.cpSync(baseline,upgrade,{recursive:true});fs.writeFileSync(path.join(upgrade,'release-manifest.json'),JSON.stringify(previous));fs.writeFileSync(path.join(upgrade,'my-file.txt'),'legacy personal file');
  check(install(setup,upgrade).exit===0&&JSON.parse(fs.readFileSync(path.join(upgrade,'resources/app/package.json'),'utf8')).version===version,'actual '+previousVersion+' payload upgrades to '+version);check(fs.readFileSync(path.join(upgrade,'my-file.txt'),'utf8')==='legacy personal file','legacy upgrade preserves unknown file');
  check(execute(setup,['/quiet','/uninstall','/target',upgrade,'/no-register','/no-shortcuts']).exit===0,'upgraded app uninstalls through installer outside target');
  const repair=path.join(owned,'repair-'+baselineIndex);fs.cpSync(baseline,repair,{recursive:true});for(const name of ['release-manifest.json','.oleaf-install.json']){const file=path.join(repair,name);if(fs.existsSync(file))fs.unlinkSync(file);}
  fs.writeFileSync(path.join(repair,'my-file.txt'),'legacy personal file');fs.writeFileSync(path.join(repair,'resources/app/web/personal-notes.txt'),'renderer personal file');
  check(install(setup,repair).exit===0,'actual legacy payload without manifest repairs and upgrades');
  check(fs.readFileSync(path.join(repair,'my-file.txt'),'utf8')==='legacy personal file'&&fs.readFileSync(path.join(repair,'resources/app/web/personal-notes.txt'),'utf8')==='renderer personal file','manifest-free legacy repair preserves unknown files including renderer folder');
  check(execute(setup,['/quiet','/uninstall','/target',repair,'/no-register','/no-shortcuts']).exit===0,'repaired legacy installation uninstalls');
 }
 // A package byte flip, invalid offsets/length/hash/magic and truncation must fail before mutation.
 const size=fs.statSync(setup).size;const footer=Buffer.alloc(64);let fd=fs.openSync(setup,'r');fs.readSync(fd,footer,0,64,size-64);fs.closeSync(fd);const offset=Number(footer.readBigInt64LE(0));
 for(const kind of ['archive-byte','offset','length','hash','magic','truncated']){
  const damaged=path.join(owned,'damaged');fs.mkdirSync(damaged,{recursive:true});const bad=path.join(damaged,path.basename(setup));fs.copyFileSync(setup,bad);fd=fs.openSync(bad,'r+');
  const at=kind==='archive-byte'?offset+1024:kind==='offset'?size-64:kind==='length'?size-56:kind==='hash'?size-48:size-1;
  if(kind==='truncated')fs.ftruncateSync(fd,size-1);else{const byte=Buffer.alloc(1);fs.readSync(fd,byte,0,1,at);byte[0]^=0x40;fs.writeSync(fd,byte,0,1,at);}fs.closeSync(fd);
  const result=install(bad);check(result.exit!==0&&hash(path.join(target,'OLeaf.exe'))===appHash,'reject '+kind+' before replacing app');
  if(kind==='magic'){const v=execute(process.execPath,[path.join(root,'scripts/verify-oleaf-installer.cjs'),bad,path.join(owned,'invalid-artifact.json')]);check(v.exit!==0,'artifact verifier rejects invalid native magic');}
  fs.unlinkSync(bad);
 }
 // Locks are held by a small task-owned test process, never by altering a user's process.
 const lockExe=path.join(owned,'FileLock.Tests.exe'),fw=path.join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
 let r=spawnSync(fw,['/nologo','/out:'+lockExe,path.join(root,'installer/windows/FileLock.Tests.cs')],{encoding:'utf8',windowsHide:true});assert.equal(r.status,0,r.stdout+r.stderr);
 const ready=path.join(owned,'lock-ready');const locker=spawn(lockExe,[path.join(target,'ffmpeg.dll'),ready],{stdio:['pipe','ignore','ignore'],windowsHide:true});
 try{await wait(()=>fs.existsSync(ready));const u=execute(path.join(target,'Uninstall OLeaf.exe'),['/QUIET','/UNINSTALL','/TARGET',target,'/no-register','/no-shortcuts','/report',report]);check(u.exit!==0&&fs.existsSync(path.join(target,'.oleaf-install.json'))&&fs.existsSync(path.join(target,'OLeaf.exe')),'quiet self-uninstall waits and propagates locked-file failure');}finally{locker.stdin.end('\n');await new Promise(r=>locker.once('exit',r));}
 const uninstalled=execute(path.join(target,'Uninstall OLeaf.exe'),['/quiet','/uninstall','/target',target,'/no-register','/no-shortcuts','/report',report]);
 check(uninstalled.exit===0&&!fs.existsSync(path.join(target,'OLeaf.exe')),'quiet self-uninstall completes before reporting success');
 await wait(()=>!fs.existsSync(path.join(target,'Uninstall OLeaf.exe')));
 check(fs.readFileSync(path.join(target,'personal-note.txt'),'utf8')==='preserve this file','uninstall preserves unknown files');
 check(fs.readFileSync(path.join(profile,'rooms.json'),'utf8')==='saved rooms','profile and room data untouched');
 check(!fs.existsSync(path.join(target,'.oleaf-install.json')),'owned receipt removed after successful uninstall');
 fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify({version,installer:setup,sha256:hash(setup),checks,passed:checks.length,liveInstallTouched:false,cleanVmTested:false},null,2));
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>{
 const receipt=JSON.parse(fs.readFileSync(path.join(owned,'OWNED.json'),'utf8'));if(path.dirname(owned)===path.resolve(os.tmpdir())&&receipt.root===owned&&receipt.purpose==='OLeaf installer acceptance')fs.rmSync(owned,{recursive:true,force:true,maxRetries:4,retryDelay:100});
});
