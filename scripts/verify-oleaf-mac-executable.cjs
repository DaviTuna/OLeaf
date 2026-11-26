'use strict';
// Start the actual packaged binary with an isolated profile and an ephemeral
// loopback debugger. Only this owned test process is stopped during cleanup.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process'),assert=require('node:assert/strict');
const WebSocket=require('ws');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function verify(bundle) {
  assert.equal(process.platform,'darwin');
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-mac-executable-'));
  let child,socket,stderr='',exited=false;
  try {
    child=spawn(path.join(bundle,'Contents/MacOS/OLeaf'),['--remote-debugging-port=0','--remote-debugging-address=127.0.0.1'],{
      env:{...process.env,OLEAF_TEST_HEADLESS:'1',OLEAF_TEST_PROFILE:profile,OLEAF_TEST_CONFIG:''},stdio:['ignore','pipe','pipe'],shell:false,
    });
    let launchError;
    child.once('error',error=>{launchError=error;exited=true;});
    child.once('exit',()=>{exited=true;});
    child.stderr.on('data',data=>{stderr=(stderr+data.toString()).slice(-32768);});
    child.stdout.resume();
    let target;
    const deadline=Date.now()+30000;
    while(Date.now()<deadline && !target) {
      if(exited) throw launchError || new Error('O executável Mac encerrou antes de carregar a interface: '+stderr.slice(-1500));
      const endpoint=/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(stderr);
      if(endpoint) {
        try {
          const response=await fetch('http://127.0.0.1:'+endpoint[1]+'/json/list');
          const pages=await response.json();
          target=pages.find(page=>page.type==='page' && /^http:\/\/127\.0\.0\.1:\d+\/preview\.html$/.test(page.url));
        } catch {}
      }
      if(!target) await pause(100);
    }
    assert.ok(target,'O executável Mac não abriu a interface no prazo esperado.');
    socket=new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Debugger local não respondeu.')),5000);socket.once('open',()=>{clearTimeout(timer);resolve();});socket.once('error',error=>{clearTimeout(timer);reject(error);});});
    let sequence=0;
    const evaluate=expression=>new Promise((resolve,reject)=>{
      const id=++sequence,timer=setTimeout(()=>finish(Error('A interface Mac não respondeu.')),5000);
      const listener=bytes=>{
        const message=JSON.parse(bytes.toString());
        if(message.id!==id)return;
        finish(message.error || message.result?.exceptionDetails,message.result?.result?.value);
      };
      function finish(error,value){clearTimeout(timer);socket.removeListener('message',listener);if(error)reject(Error(JSON.stringify(error)));else resolve(value);}
      socket.on('message',listener);
      socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));
    });
    let ready=false;
    while(Date.now()<deadline && !ready) {
      ready=await evaluate(`(async()=>{const c=await window.vilaPilot?.getConfig();return c?.direct===true && !!window.vilaCapture && !!window.oleafDirect && document.body.innerText.includes('OLeaf')})()`);
      if(!ready) await pause(100);
    }
    assert.equal(ready,true,'A interface do aplicativo Mac não ficou pronta.');
    console.log(JSON.stringify({packagedExecutable:true,platform:process.platform,arch:process.arch,uiReady:true,isolatedProfile:true}));
  } finally {
    socket?.close();
    if(child && !exited) {child.kill('SIGTERM');await Promise.race([new Promise(resolve=>child.once('exit',resolve)),pause(3000)]);if(!exited)child.kill('SIGKILL');}
    fs.rmSync(profile,{recursive:true,force:true});
  }
}
if(require.main===module)verify(path.resolve(process.argv[2])).catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports={verify};
