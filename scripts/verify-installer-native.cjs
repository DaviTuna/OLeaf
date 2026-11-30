'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),unitOnly=process.argv[2]==='--unit-only';
const setup=unitOnly?null:path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);fs.mkdirSync(out,{recursive:true});
const fw=path.join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319'),sources=['Core','Discovery','UserData','Registration','Runtime','Shell'].map(n=>path.join(root,'installer/windows',n+'.cs'));
const config=path.join(out,'TestConfig.cs');fs.writeFileSync(config,'namespace OLeaf.Setup {static class BuildConfig {public const string PayloadHash="";public const bool Uninstaller=false;}}');
const checks=[];
function run(exe,args,label,timeout=60000){const r=spawnSync(exe,args,{cwd:root,encoding:'utf8',windowsHide:true,timeout,maxBuffer:8*1024*1024});fs.writeFileSync(path.join(out,label+'.log'),(r.stdout||'')+(r.stderr||''));assert.equal(r.status,0,label+': '+(r.stdout||'')+(r.stderr||''));return r.stdout;}
function compile(name,extra,refs=[]){const exe=path.join(out,name+'.exe');run(path.join(fw,'csc.exe'),['/nologo','/utf8output','/out:'+exe,...(name==='Record.Tests'?['/win32manifest:'+path.join(root,'installer/windows/setup.manifest')]:[]),'/r:System.Web.Extensions.dll','/r:Microsoft.CSharp.dll',...refs.map(r=>'/r:'+r),...extra],'compile-'+name);return exe;}
for(const name of ['Core','Upgrade','Shell','Registration']){const exe=compile(name+'.Tests',[...sources,path.join(root,'installer/windows',name+'.Tests.cs'),config]);const text=run(exe,[],name);const m=text.match(/(?:TOTAL |)(\d+) checks passed|TOTAL (\d+)/);const passed=m?Number(m[1]||m[2]):0;assert.ok(passed);checks.push({suite:name,passed});console.log(name+': '+passed+' passed');}
if(!unitOnly){
 // The CLR resolves by assembly identity, so the tested final EXE must itself
 // occupy Setup.Host.exe in this isolated harness, not a prior host build.
 const host=path.join(out,'Setup.Host.exe');fs.copyFileSync(setup,host);assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(host)).digest('hex'),require('node:crypto').createHash('sha256').update(fs.readFileSync(setup)).digest('hex'));
 const refs=['System.Xaml.dll',...['PresentationCore.dll','PresentationFramework.dll','WindowsBase.dll'].map(n=>path.join(fw,'WPF',n)),host];
 const visual=compile('Visual.Tests',[path.join(root,'installer/windows/Visual.Tests.cs')],refs);const text=run(visual,[setup,path.join(out,'visual'),'install'],'Visual',180000);const passed=Number(text.match(/TOTAL (\d+)/)[1]);checks.push({suite:'Visual',passed});console.log('Visual: '+passed+' passed');
 if(process.argv[4]){const record=compile('Record.Tests',[path.join(root,'installer/windows/Record.Tests.cs')],[...refs,'System.Drawing.dll']);run(record,[setup,path.join(out,'record'),path.resolve(process.argv[4]),...(process.argv.includes("--interactions")?["interactions"]:[])],'Record',35000);run(process.execPath,[path.join(root,'scripts/verify-installer-recording.cjs'),path.join(out,'record/recording-samples.json'),path.join(out,'record/OLeaf-instalador-real.mp4'),path.resolve(process.argv[4])],'Record-quality');run(process.execPath,[path.join(root,'scripts/verify-installer-layout-motion.cjs'),path.join(out,'record/layout-samples.json')],'Record-layout');checks.push({suite:'Real window recording',passed:1});console.log('Real window recording: passed');}
}
fs.writeFileSync(path.join(out,'native-results.json'),JSON.stringify({installer:setup,checks,passed:checks.reduce((n,c)=>n+c.passed,0),isolated:true,liveInstallTouched:false},null,2));
