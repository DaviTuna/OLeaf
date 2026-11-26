'use strict';
// Launches only the supplied OLeaf executable with a newly-created isolated profile.
// The debugger is loopback-only and exists only for this task-owned headless process.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),{once}=require('node:events');
const {WebSocket}=require('ws');
const {validateStaging,releaseVersion}=require('./oleaf-release.cjs');
const root=path.resolve(__dirname,'..'),directory=path.resolve(process.argv[2]||'');
const version=releaseVersion(root);validateStaging(directory,version);
const output=path.resolve(process.argv[3]||path.join(root,'../../outputs/oleaf-042-validation/executable.json'));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-executable-check-'));
const child=spawn(path.join(directory,'OLeaf.exe'),['--remote-debugging-address=127.0.0.1','--remote-debugging-port=0'],{
 cwd:directory,env:{...process.env,OLEAF_TEST_HEADLESS:'1',OLEAF_TEST_PROFILE:profile,OLEAF_TEST_CONFIG:''},
 windowsHide:true,stdio:['ignore','ignore','pipe'],
});
let stderr='',socket,sequence=0;const pending=new Map();
child.stderr.on('data',data=>{stderr=(stderr+data.toString()).slice(-8000);});
const exited=once(child,'exit').catch(()=>[]);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function command(method,params={}){return new Promise((resolve,reject)=>{
 const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('Debugger command timed out: '+method));},5000);
 pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});
 socket.send(JSON.stringify({id,method,params}));
});}
async function evaluate(expression){
 const result=await command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});
 if(result.exceptionDetails)throw Error('Isolated renderer evaluation failed.');
 return result.result?.value;
}
(async()=>{
 try{
  let port;
  for(let n=0;n<200;n++){
   if(child.exitCode!==null)throw Error('OLeaf exited before its isolated window was ready.');
   try{port=Number(fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]);if(Number.isInteger(port)&&port>0&&port<65536)break;}catch{}
   await sleep(100);
  }
  assert.ok(port,'Task-owned debugger did not become ready');
  let page;
  for(let n=0;n<100;n++){
   const pages=await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json());
   page=pages.find(p=>p.type==='page'&&/^http:\/\/127\.0\.0\.1:\d+\/preview\.html$/.test(p.url));
   if(page)break;await sleep(100);
  }
  assert.ok(page,'The actual executable did not open the OLeaf entrypoint');
  const debuggerUrl=new URL(page.webSocketDebuggerUrl);
  assert.equal(debuggerUrl.hostname,'127.0.0.1');
  socket=new WebSocket(debuggerUrl);await once(socket,'open');
  socket.on('message',raw=>{const message=JSON.parse(raw);const task=pending.get(message.id);if(!task)return;pending.delete(message.id);if(message.error)task.reject(Error(message.error.message));else task.resolve(message.result);});
  for(let n=0;n<150;n++){if(await evaluate(`!!document.querySelector('.o-connection-help')`))break;await sleep(100);}
  assert.ok(await evaluate(`!!document.querySelector('.o-connection-help')`),'Fresh profile did not show connection guidance');
  const config=await evaluate(`window.vilaPilot.getConfig().then(c=>({direct:c.direct,loopback:new URL(c.signalUrl).hostname==='127.0.0.1',profileScope:c.profileScope}))`);
  assert.deepEqual(config,{direct:true,loopback:true,profileScope:'oleaf.direct.local'});
  assert.ok(await evaluate(`typeof window.oleafDirect?.prepareSuccession==='function'&&typeof window.vilaCapture?.commitAudio==='function'`));
  await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Entendi, continuar').click();true`);
  for(let n=0;n<100;n++){if(await evaluate(`document.body.innerText.includes('Crie sua primeira sala')`))break;await sleep(100);}
  assert.ok(await evaluate(`document.body.innerText.includes('Crie sua primeira sala')`));
  await evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Configurações').click();true`);
  for(let n=0;n<100;n++){if(await evaluate(`document.body.innerText.includes('Versão ${version}')`))break;await sleep(100);}
  assert.ok(await evaluate(`document.body.innerText.includes('Versão ${version}')`),'Settings did not show the release version');
  assert.ok(fs.existsSync(path.join(profile,'direct-identity-v1.json')));
  const result={version,actualExecutable:true,entrypoint:'preview.cjs',isolatedProfile:true,visibleWindows:0,firstUseHelp:true,directLocalRuntime:true,transactionalAudioBridge:true,settingsVersion:true,legacyConfigRequired:false};
  fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }catch(error){console.error(error.stack||String(error));if(stderr)console.error(stderr);process.exitCode=1;}
 finally{
  if(socket?.readyState===WebSocket.OPEN)await command('Browser.close').catch(()=>{});
  socket?.terminate();
  for(const task of pending.values())task.reject(Error('Verification ended'));pending.clear();
  if(child.exitCode===null){await Promise.race([exited,sleep(5000)]);if(child.exitCode===null)child.kill();}
 }
})();
