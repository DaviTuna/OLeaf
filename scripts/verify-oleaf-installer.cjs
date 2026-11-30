'use strict';
// Inspects/extracts the installer without running installation or uninstallation.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {releaseVersion,validateStaging}=require('./oleaf-release.cjs');
const root=path.resolve(__dirname,'..'),version=releaseVersion(root);
const installer=path.resolve(process.argv[2]||'');
assert.equal(path.basename(installer),`OLeaf-Setup-${version}-x64.exe`);
assert.ok(fs.statSync(installer).size>1_000_000,'Installer is missing or incomplete');
const output=path.resolve(process.argv[3]||path.join(root,'../../outputs/oleaf-042-validation/installer.json'));
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-installer-check-'));
try {
const outer=path.join(temporary,'outer'),payload=path.join(temporary,'payload');
const desktop=require('node:module').createRequire(path.join(root,'apps/desktop/package.json'));
const lib=require.resolve('app-builder-lib',{paths:[path.dirname(desktop.resolve('electron-builder'))]});
const seven=require(require.resolve('7zip-bin',{paths:[path.dirname(lib)]})).path7za;
function extract(archive,directory){
 fs.mkdirSync(directory,{recursive:true});
 const result=spawnSync(seven,['x',archive,'-o'+directory,'-y','-bd','-bso0','-bsp0'],{windowsHide:true,shell:false,encoding:'utf8',maxBuffer:4*1024*1024});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error('Failed to inspect installer archive: '+(result.stderr||result.stdout).slice(-1500));
}
function files(directory){
 const result=[];
 for(const entry of fs.readdirSync(directory,{withFileTypes:true})){
  const file=path.join(directory,entry.name);
  assert.ok(!entry.isSymbolicLink(),'Unexpected archive link');
  if(entry.isDirectory())result.push(...files(file));else if(entry.isFile())result.push(file);
 }
 return result;
}
// Native OLeaf 1.0 stores one authenticated 7z archive after the managed UI host.
const trailer=Buffer.alloc(64),input=fs.openSync(installer,'r'),size=fs.statSync(installer).size;
fs.readSync(input,trailer,0,64,size-64);
const native=trailer.toString('ascii',48)==='OLEAF-OFFLINE-1!';
assert.ok(native,'Invalid native OLeaf installer signature');
if(native){
 const offset=Number(trailer.readBigInt64LE(0)),length=Number(trailer.readBigInt64LE(8));
 assert.ok(offset>=1024&&length>=32&&offset+length+64===size,'Invalid offline payload envelope');
 const archive=path.join(temporary,'application.7z'),out=fs.openSync(archive,'w'),buffer=Buffer.alloc(1024*1024),sha=crypto.createHash('sha256');
 try{let copied=0;while(copied<length){const n=fs.readSync(input,buffer,0,Math.min(buffer.length,length-copied),offset+copied);assert.ok(n>0);fs.writeSync(out,buffer,0,n);sha.update(buffer.subarray(0,n));copied+=n;}assert.equal(sha.digest('hex'),trailer.subarray(16,48).toString('hex'),'Payload SHA-256');}finally{fs.closeSync(out);}
 extract(archive,outer);
}else extract(installer,outer);
fs.closeSync(input);
const archives=files(outer).filter(file=>/^app-64\.7z$/i.test(path.basename(file)));
// 7-Zip may expose the NSIS payload directly instead of preserving app-64.7z.
assert.ok(archives.length<=1,'Expected one offline x64 application payload');
if(archives.length===1)extract(archives[0],payload);
const payloadRoot=archives.length===1?payload:outer;
const metadata=files(payloadRoot).filter(file=>file.endsWith(path.join('resources','app','package.json')));
assert.equal(metadata.length,1,'The installer must contain the current application');
const applicationRoot=path.dirname(path.dirname(path.dirname(metadata[0])));
const checked=validateStaging(applicationRoot,version);
assert.ok(!fs.existsSync(path.join(applicationRoot,'Codigo-fonte')),'Source must be separate');
assert.deepEqual(fs.readdirSync(path.join(applicationRoot,'locales')).sort(),['en-US.pak','pt-BR.pak']);
const manifest=JSON.parse(fs.readFileSync(path.join(applicationRoot,'release-manifest.json'),'utf8'));
assert.equal(manifest.version,version);
for(const [name,hash] of Object.entries(manifest.files))assert.equal(checked.files[name],hash,'Installer payload differs from built staging: '+name);
assert.deepEqual(Object.keys(checked.files).sort(),Object.keys(manifest.files).sort(),'Installer payload has unexpected or missing files');
const result={version,installer,installerBytes:fs.statSync(installer).size,sha256:crypto.createHash('sha256').update(fs.readFileSync(installer)).digest('hex'),
 allPayloadHashesVerified:true,verifiedFiles:Object.keys(manifest.files).length,offlinePayload:true,nativeInstaller:native,sourceSeparate:true,installerExecuted:false,cleanVmTested:false};
fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(result,null,2));console.log(JSON.stringify(result));
} finally {
 if(path.dirname(temporary)===path.resolve(os.tmpdir())&&path.basename(temporary).startsWith('oleaf-installer-check-'))fs.rmSync(temporary,{recursive:true,force:true});
}
