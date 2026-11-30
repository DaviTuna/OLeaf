'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),input=path.resolve(process.argv[2]),output=path.resolve(process.argv[3]);fs.mkdirSync(output,{recursive:true});
const host=path.join(output,'Setup.Host.exe');fs.copyFileSync(input,host);
const fw=path.join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319'),exe=path.join(output,'Interaction.Tests.exe');
function run(file,args){const r=spawnSync(file,args,{cwd:root,encoding:'utf8',windowsHide:true,timeout:45000,maxBuffer:2*1024*1024});if(r.stdout)process.stdout.write(r.stdout);if(r.stderr)process.stderr.write(r.stderr);assert.equal(r.status,0,file+' failed');return r.stdout;}
run(path.join(fw,'csc.exe'),['/nologo','/utf8output','/out:'+exe,'/r:System.Xaml.dll',...['PresentationCore.dll','PresentationFramework.dll','WindowsBase.dll'].map(n=>'/r:'+path.join(fw,'WPF',n)),'/r:'+host,path.join(root,'installer/windows/Interaction.Tests.cs')]);
const fixtureSource=path.join(output,'Fixture.cs'),fixture=path.join(output,'Fixture.exe');
fs.writeFileSync(fixtureSource,'using System; using System.Threading; class Fixture { static void Main(){ Console.WriteLine("READY"); Thread.Sleep(30000); } }');
run(path.join(fw,'csc.exe'),['/nologo','/out:'+fixture,fixtureSource]);
const text=run(exe,[input,output,fixture]);fs.writeFileSync(path.join(output,'result.json'),JSON.stringify({passed:Number(text.match(/TOTAL (\d+)/)[1]),source:input},null,2));

