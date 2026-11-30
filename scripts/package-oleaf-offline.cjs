'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {releaseVersion,validateStaging,requiredApplicationFiles}=require('./oleaf-release.cjs');
const {exportSource}=require('./export-oleaf-source.cjs');
const root=path.resolve(__dirname,'..');
function run(exe,args,cwd=root){const r=spawnSync(exe,args,{cwd,encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024});if(r.error)throw r.error;if(r.status!==0)throw Error((r.stdout??'')+(r.stderr??''));return r.stdout;}
function hash(p){return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');}
function json(p,v){fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n');}
function compile(output,folder,metadata,extractor,hashValue){
 const config=path.join(folder,path.basename(output)+'.Config.cs');fs.writeFileSync(config,'namespace OLeaf.Setup { static class BuildConfig { public const string PayloadHash = "'+hashValue+'"; public const bool Uninstaller = '+(path.basename(output).startsWith('Uninstall')?'true':'false')+'; } }');
 const framework=path.join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319');
 const references=['System.dll','System.Core.dll','System.Xaml.dll','System.Web.Extensions.dll','System.Windows.Forms.dll','Microsoft.CSharp.dll',...['PresentationCore.dll','PresentationFramework.dll','WindowsBase.dll'].map(f=>path.join(framework,'WPF',f))];
 const args=['/nologo','/target:winexe','/platform:x64','/optimize+','/debug-','/utf8output','/main:OLeaf.Setup.Program','/out:'+output,'/win32icon:'+path.join(root,'apps/desktop/build/icon.ico'),'/win32manifest:'+path.join(root,'installer/windows/setup.manifest'),...references.map(r=>'/r:'+r)];
 const resources=[[path.join(root,'installer/windows/Window.xaml'),'Window.xaml'],[path.join(root,'installer/windows/assets/forest.jpg'),'forest.jpg'],[path.join(root,'apps/desktop/build/icon.png'),'icon.png'],[metadata,'payload.json']];
 if(extractor){const compressed=path.join(folder,'extractor.gz');fs.writeFileSync(compressed,require('node:zlib').gzipSync(fs.readFileSync(extractor),{level:9}));resources.push([compressed,'7za.exe']);}
 for(const [file,name]of resources)args.push('/resource:'+file+','+name);
 args.push(...['Core.cs','Discovery.cs','UserData.cs','Registration.cs','Runtime.cs','Shell.cs','Motion.cs','Interactions.cs','App.cs'].map(f=>path.join(root,'installer/windows',f)),config);
 run(path.join(framework,'csc.exe'),args);return output;
}
async function tool(config,to){if(fs.existsSync(to)&&hash(to)===config.sha256)return;const r=await fetch(config.url,{signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('Ferramenta de build indisponível: '+r.status);const data=Buffer.from(await r.arrayBuffer());if(crypto.createHash('sha256').update(data).digest('hex')!==config.sha256)throw Error('SHA-256 da ferramenta de build não corresponde.');fs.writeFileSync(to,data);}
async function appendPayload(host,archive,output){
 fs.copyFileSync(host,output);const offset=fs.statSync(host).size,length=fs.statSync(archive).size;
 const input=fs.openSync(archive,'r'),dest=fs.openSync(output,'a'),buffer=Buffer.alloc(1024*1024);try{let n;while((n=fs.readSync(input,buffer,0,buffer.length))>0)fs.writeSync(dest,buffer,0,n);const trailer=Buffer.alloc(64);trailer.writeBigInt64LE(BigInt(offset),0);trailer.writeBigInt64LE(BigInt(length),8);Buffer.from(hash(archive),'hex').copy(trailer,16);trailer.write('OLEAF-OFFLINE-1!',48,'ascii');fs.writeSync(dest,trailer);}finally{fs.closeSync(input);fs.closeSync(dest);}
}
async function main(){
 if(process.platform!=='win32'||process.arch!=='x64'||process.argv.includes('--linux'))throw Error('Este instalador requer build em Windows x64.');
 const idArg=process.argv.find(a=>a.startsWith('--build-id=')),outArg=process.argv.find(a=>a.startsWith('--out-dir='));const buildId=idArg?idArg.slice(11):'';if(buildId&&!/^[a-z0-9-]{1,40}$/.test(buildId))throw Error('Identificador de build inválido.');
 const version=releaseVersion(root),release=outArg?path.resolve(outArg.slice(10)):path.join(root,'apps/desktop/release');fs.mkdirSync(release,{recursive:true});
 for(const name of ['OLeaf-Setup-'+version+'-x64.exe','OLeaf-'+version+'-Codigo-fonte.zip'])if(fs.existsSync(path.join(release,name)))throw Error('O artefato já existe; escolha outra saída: '+name);
 const area=path.join(root,'.risk','offline-installer-'+version+(buildId?'-'+buildId:''));if(fs.existsSync(area))throw Error('A pasta de build já existe. Use outro --build-id: '+area);fs.mkdirSync(area,{recursive:true});json(path.join(area,'OWNED.json'),{root,version,purpose:'offline-installer',buildId});
 const tools=JSON.parse(fs.readFileSync(path.join(root,'installer/windows/tools.json'),'utf8'));
 const extractor=path.join(area,'7zr.exe'),source7=path.join(area,'7z2606-src.7z');
 // Build-time tool fetching only. The resulting installer contains no download or networking code.
 const cache=path.join(root,'.risk/installer-100');for(const name of ['7zr.exe','7z2606-src.7z'])if(fs.existsSync(path.join(cache,name)))fs.copyFileSync(path.join(cache,name),path.join(area,name));
 await tool(tools.extractor,extractor);await tool(tools.source,source7);
 const seven=require(path.join(root,'node_modules/.pnpm/7zip-bin@5.2.0/node_modules/7zip-bin')).path7za;
 run(extractor,['e',source7,'DOC/License.txt','DOC/copying.txt','-o'+area,'-y']);
 const stage=path.join(area,'payload'),app=path.join(stage,'resources/app');fs.mkdirSync(app,{recursive:true});
 if(!process.argv.includes('--prebuilt'))run(process.execPath,[path.join(root,'scripts/build-oleaf-assets.cjs')]);
 const runtime=path.join(root,'apps/desktop/node_modules/electron/dist');
 for(const name of fs.readdirSync(runtime)){if(name==='locales'||name==='resources')continue;fs.cpSync(path.join(runtime,name),path.join(stage,name==='electron.exe'?'OLeaf.exe':name),{recursive:true});}
 fs.mkdirSync(path.join(stage,'locales'));for(const locale of ['pt-BR.pak','en-US.pak'])fs.copyFileSync(path.join(runtime,'locales',locale),path.join(stage,'locales',locale));
 fs.copyFileSync(path.join(runtime,'LICENSE'),path.join(stage,'LICENSE.electron.txt'));
 run(process.execPath,['scripts/brand-oleaf-portable.cjs',path.join(stage,'OLeaf.exe'),version]);
 for(const relative of requiredApplicationFiles){if(relative.startsWith('web/'))continue;const to=path.join(app,relative);fs.mkdirSync(path.dirname(to),{recursive:true});let from=path.join(root,'apps/desktop',relative);if(relative==='bin/vila-audio-router.exe')from=process.env.OLEAF_AUDIO_BINARY||path.join(root,'native/audio-router/target/x86_64-pc-windows-msvc/release/vila-audio-router.exe');fs.copyFileSync(from,to);}
 fs.cpSync(path.join(root,'apps/web/dist'),path.join(app,'web'),{recursive:true});json(path.join(app,'package.json'),{name:'oleaf',private:true,version,main:'preview.cjs'});
 for(const file of ['LICENSE','VILA_ATTRIBUTION.md','THIRD_PARTY_NOTICES.md'])fs.copyFileSync(path.join(root,file),path.join(stage,file));fs.cpSync(path.join(root,'LICENSES'),path.join(stage,'LICENSES'),{recursive:true});
 fs.copyFileSync(path.join(area,'License.txt'),path.join(stage,'LICENSES/7zip-26.06.txt'));fs.copyFileSync(path.join(area,'copying.txt'),path.join(stage,'LICENSES/LGPL-2.1.txt'));
 const sourceName='OLeaf-'+version+'-Codigo-fonte.zip';
 fs.writeFileSync(path.join(stage,'FONTE-E-LICENCAS.txt'),'OLeaf '+version+' — TTKPRODUCTIONS\r\nGNU AGPL versão 3.\r\nO código-fonte correspondente é entregue separadamente em '+sourceName+', ao lado do Setup.\r\nMantenha os dois arquivos disponíveis juntos ao redistribuir a versão.\r\nInclui runtime Electron/Chromium e o utilitário 7zr 26.06, não modificado (domínio público). As licenças estão em LICENSE e LICENSES.\r\nO fonte do 7-Zip 26.06 também está no ZIP separado.\r\nA instalação é totalmente offline. O compartilhamento entre PCs exige uma conexão de rede.\r\n');
 const empty=path.join(area,'empty.json');json(empty,{});compile(path.join(stage,'Uninstall OLeaf.exe'),area,empty,null,'');
 const manifest=validateStaging(stage,version);json(path.join(stage,'release-manifest.json'),manifest);
 const entries=Object.fromEntries(Object.entries(manifest.files).map(([name,value])=>[name,{Hash:value,Size:fs.statSync(path.join(stage,name)).size}]));entries['release-manifest.json']={Hash:hash(path.join(stage,'release-manifest.json')),Size:fs.statSync(path.join(stage,'release-manifest.json')).size};
 const metadata=path.join(area,'payload.json');json(metadata,{Version:version,UnpackedBytes:Object.values(entries).reduce((n,f)=>n+f.Size,0),Files:entries});
 const archive=path.join(area,'application.7z');console.log('Compressing offline payload, one worker…');
 run(extractor,['a','-t7z',archive,'.','-mx=9','-m0=LZMA2:d=64m','-mmt=1','-ms=on','-bd'],stage);
 run(extractor,['t',archive,'-bd']);
 const host=compile(path.join(area,'Setup.Host.exe'),area,metadata,extractor,hash(archive));
 const setup=path.join(release,'OLeaf-Setup-'+version+'-x64.exe');await appendPayload(host,archive,setup);
 const source=path.join(area,'corresponding-source');exportSource(root,source);fs.mkdirSync(path.join(source,'third-party'),{recursive:true});fs.copyFileSync(source7,path.join(source,'third-party/7z2606-src.7z'));
 const zip=path.join(release,sourceName);if(fs.existsSync(zip))throw Error('O ZIP de fonte já existe: '+zip);run(seven,['a','-tzip',zip,'.','-mx=9','-mmt=1','-bd'],source);run(seven,['t',zip,'-bd']);
 const receipt={version,offline:true,installer:'native-wpf',staging:stage,area,sourceSeparate:true,locales:['pt-BR','en-US'],compressedBytes:fs.statSync(archive).size,installedBytes:Object.values(entries).reduce((n,f)=>n+f.Size,0),artifacts:[setup,zip].map(file=>({file,size:fs.statSync(file).size,sha256:hash(file)})),manifest};
 json(path.join(release,'oleaf-release.json'),receipt);fs.writeFileSync(path.join(release,'SHA256SUMS.txt'),receipt.artifacts.map(f=>f.sha256+'  '+path.basename(f.file)).join('\n')+'\n');console.log(JSON.stringify({...receipt,manifest:undefined},null,2));return receipt;
}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1});
module.exports={main,appendPayload,compile};
