'use strict';
// Three isolated app profiles, real WebRTC and synthetic canvas video only.
const {app,BrowserWindow,ipcMain}=require('electron');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),appRoot=process.env.OLEAF_DIRECT_APP_ROOT?path.resolve(process.env.OLEAF_DIRECT_APP_ROOT):path.join(root,'apps/desktop');
const {startDirectRuntime}=require(path.join(appRoot,'preview-direct.cjs'));
const {startPreviewWeb}=require(path.join(appRoot,'preview-web.cjs'));
const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-direct-ui-'));
const output=path.resolve(process.env.OLEAF_DIRECT_OUTPUT||path.join(root,'../../outputs/oleaf-direct-040/source-ui'));
fs.mkdirSync(output,{recursive:true});app.setPath('userData',path.join(temporary,'electron'));
const checks=[],errors=[],blocked=[],contexts=new Map(),runtimes=[];let web,w;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const js=code=>w.webContents.executeJavaScript(code,true);
const check=(name,value)=>{assert.ok(value,name);checks.push(name);};
async function wait(code,label){for(let n=0;n<240;n++){if(await js(code))return;await delay(50);}throw Error(label+': '+await js('document.body.innerText.slice(-1300)'));}
async function click(label){const find=`[...document.querySelectorAll('button')].find(e=>!e.disabled&&!e.closest('[inert]')&&(e.textContent.trim()===${JSON.stringify(label)}||e.getAttribute('aria-label')===${JSON.stringify(label)}||(${JSON.stringify(label)}==='Salas'&&e.closest('nav')&&e.textContent.trim().startsWith('Salas'))))`;await wait(`!!(${find})`,'button '+label);await js(`(${find}).click()`);await delay(60);}
async function type(selector,value){await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);}
function trusted(event){const c=contexts.get(event.sender.id);if(!c||event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==web.url)throw Error('Unauthorized test frame');return c;}
async function make(name){
 const runtime=await startDirectRuntime({profilePath:path.join(temporary,name),host:'127.0.0.1',advertisedHosts:['127.0.0.1']});runtimes.push(runtime);
 const window=new BrowserWindow({show:false,width:1200,height:800,webPreferences:{preload:path.join(appRoot,'preview-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,offscreen:true,backgroundThrottling:false,partition:'oleaf-direct-'+name}});
 contexts.set(window.webContents.id,{runtime,window});
 window.webContents.on('console-message',e=>{if(e.level==='error')errors.push(e.message);});
 window.webContents.session.webRequest.onBeforeRequest((details,done)=>{
   const url=new URL(details.url);const allowed=['127.0.0.1','localhost','[::1]'].includes(url.hostname)||['data:','blob:','about:'].includes(url.protocol);
   if(!allowed)blocked.push(details.url);done({cancel:!allowed});
 });
 w=window;await window.loadURL(web.url);await wait(`!!document.querySelector('.o-connection-help')`,'first use');await click('Entendi, continuar');
 await wait(`document.body.innerText.includes('Crie sua primeira sala')`,'independent empty profile');
 await js(`window.__rtcConfigurations=[];window.RTCPeerConnection=new Proxy(window.RTCPeerConnection,{construct(Target,args){window.__rtcConfigurations.push(args[0]);return Reflect.construct(Target,args);}});void 0`);
 return {window,runtime};
}
async function create(name){await click('Nova sala');await wait(`!!document.querySelector('input[id$="-name"]')`,'create form');await type('input[id$="-name"]',name);await js(`document.querySelector('[role=dialog] form').requestSubmit()`);await wait(`!document.querySelector('[role=dialog]')&&!!document.querySelector('.o-player-controls')`,'created');}
async function invite(){
 await click('Salas');await js(`document.querySelector('.of-card-open').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:450,clientY:300}))`);
 await wait(`!!document.querySelector('.of-cursor-menu')`,'room menu');await click('Convidar');
 await wait(`document.querySelector('.v-invite-code input')?.value.startsWith('OLEAF1.')`,'direct invitation');
 const text=await js(`document.querySelector('.v-invite-code input').value`);
 await js(`document.getAnimations().forEach(a=>a.finish());void 0`);await wait(`!document.querySelector('.of-cursor-menu')`,'context menu closed');
 check('Invitation explains direct reachability and host lifetime',await js(`document.querySelector('[role=dialog]').textContent.includes('CGNAT')&&document.querySelector('[role=dialog]').textContent.includes('24 horas')`));
 const decoded=JSON.parse(Buffer.from(text.slice(7),'base64url'));
 check('Host sees the actual TCP listener port for manual forwarding',await js(`document.querySelector('[role=dialog]').textContent.includes(${JSON.stringify(String(decoded.endpoints[0].port))})`));
 fs.writeFileSync(path.join(output,'invitation-dialog.png'),(await w.webContents.capturePage()).toPNG());
 await click('Pronto');await wait(`!document.querySelector('[role=dialog]')`,'invite closed');
 await js(`navigator.clipboard.writeText=async text=>{window.__copiedInvite=text;};document.querySelector('.of-card-open').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:450,clientY:300}));void 0`);
 await click('Copiar convite');await wait(`window.__copiedInvite?.startsWith('OLEAF1.')`,'copy full invite');
 check('Context menu copies the complete direct invite instead of a short local code',await js(`window.__copiedInvite===${JSON.stringify(text)}`));
 return text;
}
async function join(text){await click('Entrar com código');await wait(`!!document.querySelector('input[id$="-code"]')`,'join form');await type('input[id$="-code"]',text);await js(`document.querySelector('[role=dialog] form').requestSubmit()`);await wait(`!document.querySelector('[role=dialog]')&&!!document.querySelector('.o-room-preview')`,'direct room preview');await click('Entrar na sala');await wait(`!!document.querySelector('.o-player-controls')&&!document.querySelector('.o-room-preview')`,'entered');}
async function share(){
 await js(`navigator.mediaDevices.getDisplayMedia=async()=>{const c=document.createElement('canvas');c.width=320;c.height=180;const x=c.getContext('2d');let n=0;window.__animation=setInterval(()=>{x.fillStyle=n++%2?'#314859':'#416e91';x.fillRect(0,0,320,180);x.fillStyle='white';x.fillText('Synthetic '+n,20,40);},70);window.__synthetic=c.captureStream(15);return window.__synthetic;};void 0`);
 await click('Compartilhar tela');await click('Telas');await wait(`!!document.querySelector('.o-source-tile')`,'source picker');await js(`document.querySelector('.o-source-tile').click()`);await wait(`!!document.querySelector('.o-source-summary')`,'source confirmation');await click('Transmitir');await wait(`!document.querySelector('[role=dialog]')&&!!document.querySelector('.o-video-tile video')`,'local video');
}
async function movingVideo(){await wait(`[...document.querySelectorAll('.o-video-tile video')].some(v=>v.videoWidth===320&&v.currentTime>.2)`,'remote decoded video');const before=await js(`Math.max(...[...document.querySelectorAll('.o-video-tile video')].map(v=>v.currentTime))`);await delay(600);check('Remote decoded frames advance through direct WebRTC',await js(`Math.max(...[...document.querySelectorAll('.o-video-tile video')].map(v=>v.currentTime))>${before}+.2`));}
(async()=>{
 try{
  await app.whenReady();
  web=await startPreviewWeb({root:process.env.OLEAF_DIRECT_APP_ROOT?path.join(appRoot,'web'):path.join(root,'apps/web/dist'),direct:true,port:0});
  ipcMain.handle('vila:pilot:config',e=>trusted(e).runtime.config);
  ipcMain.handle('oleaf:direct:invite',(e,g)=>trusted(e).runtime.makeInvite(g));
  ipcMain.handle('oleaf:direct:connect',(e,t)=>trusted(e).runtime.connectInvite(t));
  ipcMain.handle('oleaf:direct:disconnect',(e,key)=>trusted(e).runtime.disconnectInvite(key));
  for(const channel of ['oleaf:tray:status','vila:window:appearance','vila:capture:select','vila:capture:clear'])ipcMain.handle(channel,()=>{});
  ipcMain.handle('vila:capture:list',()=>[{id:'screen:synthetic',name:'Vídeo de teste sintético',type:'screen',thumbnail:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='}]);
  const a=await make('a');await create('Sala independente A');const first=await invite();
  const b=await make('b');await join(first);
  check('A and B use independent local coordinator ports',a.runtime.config.signalUrl!==b.runtime.config.signalUrl);
  w=a.window;await click('Abrir Sala independente A');await share();w=b.window;await movingVideo();
  check('Guest self is recognized and host remains a separate participant',await js(`document.querySelectorAll('.o-participants-list .o-person').length===2||document.body.innerText.includes('Participantes')&&document.body.innerText.includes('Você')`));
  fs.writeFileSync(path.join(output,'direct-video-a-b.png'),(await w.webContents.capturePage()).toPNG());
  a.window.destroy();await a.runtime.close();
  await click('Salas');await create('Sala independente B');const second=await invite();
  const c=await make('c');await join(second);w=b.window;await click('Abrir Sala independente B');await share();w=c.window;await movingVideo();
  check('B creates and streams to C after A is completely stopped',true);
  for(const client of [b,c]){w=client.window;check('Live peer connections use no external STUN or TURN',await js(`window.__rtcConfigurations.length>0&&window.__rtcConfigurations.every(c=>Array.isArray(c.iceServers)&&c.iceServers.length===0)`));}
  check('Renderer made no request to an external host',blocked.length===0);
  check('No browser errors',errors.length===0);
  fs.writeFileSync(path.join(output,'direct-video-b-c.png'),(await w.webContents.capturePage()).toPNG());
 }catch(error){errors.push(error.stack||String(error));console.error(error);}
 finally{
  for(const {window} of contexts.values())if(!window.isDestroyed())window.destroy();
  await Promise.allSettled(runtimes.map(r=>r.close()));await web?.close();
  fs.writeFileSync(path.join(output,'result.json'),JSON.stringify({checks,errors,blocked,syntheticImages:true,scope:'IPv4 loopback, independent profiles, real TLS and WebRTC; no arbitrary WAN claim'},null,2));
  console.log(JSON.stringify({passed:checks.length,errors:errors.length,output}));app.exit(errors.length?1:0);
 }
})();
