'use strict';
const path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),{releaseVersion}=require('./oleaf-release.cjs');
function run(command,args,cwd=root,environment={}){
 const result=spawnSync(command,args,{cwd,stdio:'inherit',windowsHide:true,shell:false,env:{...process.env,...environment}});
 if(result.error)throw result.error;
 if(result.status!==0)throw Error('Falha ao construir OLeaf: '+command+' (exit '+result.status+').');
}
if(process.platform!=='win32')throw Error('O áudio nativo e o pacote OLeaf atual exigem Windows x64.');
run(process.execPath,['scripts/verify-release-version.mjs','v'+releaseVersion(root)]);
// Build the exact artifact consumed by Build-Portable; a debug-only build is never reused.
run('cargo',['build','--manifest-path','native/audio-router/Cargo.toml','--locked','--release','--target','x86_64-pc-windows-msvc','-j','1']);
const web=path.join(root,'apps/web');
run(process.execPath,[path.join(web,'node_modules/typescript/bin/tsc'),'-b'],web);
run(process.execPath,[path.join(web,'node_modules/vite/bin/vite.js'),'build'],web,{OLEAF_PREVIEW_ONLY:'1'});
run(process.execPath,['scripts/build-preview-pilot.mjs']);
