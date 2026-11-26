'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..'),privateDir=path.join(root,'.risk'),service=process.argv[2],ticket=path.resolve(process.argv[3]??'');
if(!['server','tunnel'].includes(service)||!ticket.startsWith(privateDir+path.sep))throw Error('Inicializacao invalida.');
const executable=service==='server'?process.execPath:path.join(privateDir,'tools/cloudflared-2026.11.2.exe');
const args=service==='server'?[path.join(root,'pilot/start.cjs')]:['--no-autoupdate','tunnel','--url','http://127.0.0.1:1471','--protocol','http2'];
const stdout=fs.openSync(path.join(privateDir,'vila-pilot-'+service+'.stdout.log'),'w'),stderr=fs.openSync(path.join(privateDir,'vila-pilot-'+service+'.stderr.log'),'w');
const child=spawn(executable,args,{cwd:root,windowsHide:true,detached:true,stdio:['ignore',stdout,stderr]});
child.once('error',error=>{fs.writeFileSync(ticket,JSON.stringify({error:error.message}));process.exitCode=1;});
child.once('spawn',()=>{fs.writeFileSync(ticket,JSON.stringify({pid:child.pid,executable}));child.unref();fs.closeSync(stdout);fs.closeSync(stderr);});

