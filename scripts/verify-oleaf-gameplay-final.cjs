const {app,BrowserWindow,ipcMain}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),output=process.env.OLEAF_FINAL_OUTPUT?path.resolve(process.env.OLEAF_FINAL_OUTPUT):path.resolve(root,'../../outputs/oleaf-gameplay');
fs.mkdirSync(output,{recursive:true});
app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-final-')));
const {createPilotServer}=require(process.env.OLEAF_TEST_LEGACY_SERVER || '../pilot/server.cjs');
const {startPreviewWeb}=require('../apps/desktop/preview-web.cjs');
const {registerWindowPolicy}=require('../apps/desktop/preview.cjs');
const checks=[],errors=[];let w,owner,guest,pilot,web,failMiniAuthorization=false;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const js=code=>w.webContents.executeJavaScript(code,true);
const check=(label,value)=>{assert.ok(value,label);checks.push(label)};
async function wait(code,label){for(let n=0;n<240;n++){if(await js(code))return;await delay(50)}throw Error('Timeout '+label+': '+await js('document.body.innerText.slice(-1200)'))}
async function click(label){const find=`[...document.querySelectorAll('button,input[type=checkbox]')].find(e=>!e.disabled&&!e.closest('[inert]')&&(e.textContent.trim()===${JSON.stringify(label)}||e.getAttribute('aria-label')===${JSON.stringify(label)}||(${JSON.stringify(label)}==='Salas'&&e.closest('nav')&&e.textContent.trim().startsWith('Salas'))))`;await wait(`!!(${find})`,'control '+label);await js(`(${find}).click()`);await delay(50)}
async function type(selector,value){await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`)}
async function shot(name){await delay(260);fs.writeFileSync(path.join(output,name+'.png'),(await w.webContents.capturePage()).toPNG())}
async function dismissFirstHelp(){
 await wait(`!!document.querySelector('.o-connection-help')`,'first-use connection help');
 if(process.env.OLEAF_CONNECTION_HELP_TEST==='1'&&w===owner){
  check('Fresh profile shows connection help with an inert background',await js(`document.querySelector('.v-background').inert&&document.querySelector('.o-connection-help').textContent.includes('Mantenha o firewall ativado')`));
  check('First-use help persists as pending until acknowledged',await js(`localStorage.getItem('oleaf.connection-help.v1')==='pending'`));
  await new Promise(resolve=>{w.webContents.once('did-finish-load',resolve);w.webContents.reload();});await wait(`!!document.querySelector('.o-connection-help')`,'unfinished first-use help returns');
  check('Unfinished first-use notice survives reload',true);
  await click('Ver instruções');check('Firewall help expands local instructions for the OLeaf executable',await js(`document.querySelector('#oleaf-firewall-steps').textContent.includes('OLeaf.exe')`));await shot('16-first-use-firewall');
 }
 await click('Entendi, continuar');await wait(`!document.querySelector('.o-connection-help')&&!document.querySelector('.v-background').inert`,'first-use help dismissed');
 if(process.env.OLEAF_CONNECTION_HELP_TEST==='1'&&w===owner){
  check('Acknowledgement saves seen and unlocks the app',await js(`localStorage.getItem('oleaf.connection-help.v1')==='seen'`));
  await new Promise(resolve=>{w.webContents.once('did-finish-load',resolve);w.webContents.reload();});await wait(`document.body.innerText.includes('Crie sua primeira sala')`,'acknowledged reload');
  check('Acknowledged notice does not reappear on another launch',await js(`!document.querySelector('.o-connection-help')`));
  await click('Configurações');await click('Ajuda de conexão');await wait(`!!document.querySelector('.o-connection-help')`,'manual help');
  check('Connection help is available again from settings',true);
  check('Manual help does not reset first-use acknowledgement',await js(`localStorage.getItem('oleaf.connection-help.v1')==='seen'`));
  await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));void 0`);
  await wait(`!document.querySelector('.o-connection-help')`,'help escape');
  check('Escape returns focus to the settings help button',await js(`document.activeElement.textContent==='Ajuda de conexão'`));await click('Salas');
 }
}
async function menu(){await js(`document.querySelector('.of-card-open,.of-sidebar-room>button').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:470,clientY:320}))`);await wait(`!!document.querySelector('.of-cursor-menu')`,'context menu')}
async function upload(which){await js(`document.querySelector('.of-editor input[type=file]').click=()=>{};void 0`);await click(which==='image'?'Editar ícone':'Editar banner');await click(which==='image'?'Enviar imagem':'Enviar banner');await js(`(()=>{const c=document.createElement('canvas');c.width=which==='image'?96:720;c.height=which==='image'?96:200;const x=c.getContext('2d');x.fillStyle=which==='image'?'#2c426d':'#102c35';x.fillRect(0,0,c.width,c.height);x.fillStyle='#f6c596';x.beginPath();x.arc(c.width/2,c.height*.42,c.height*.23,0,Math.PI*2);x.fill();c.toBlob(b=>{const t=new DataTransfer();t.items.add(new File([b],'test-'+which+'.png',{type:'image/png'}));const input=document.querySelector('.of-editor input[type=file]');input.files=t.files;input.dispatchEvent(new Event('change',{bubbles:true}));});})()`.replaceAll('which',JSON.stringify(which)));await wait(which==='image'?`!!document.querySelector('.of-edit-image img')`:`!!document.querySelector('.of-edit-banner img')`,'image prepared');await delay(170)}
async function makeWindow(partition){const b=new BrowserWindow({show:false,width:1440,height:900,titleBarStyle:'hidden',titleBarOverlay:{color:'#0a0a0b',symbolColor:'#eeeeee',height:38},webPreferences:{preload:path.join(root,'apps/desktop/preview-preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,offscreen:true,backgroundThrottling:false,partition}});b.webContents.on('console-message',e=>{if(e.level==='error')errors.push(e.message)});return b}
(async()=>{
 await app.whenReady();pilot=createPilotServer({accessKey:'oleaf-final-isolated-test-not-production-key',iceServers:[{urls:'stun:127.0.0.1:9'}],port:0});const bound=await pilot.start();const config={signalUrl:bound.url.replace('http:','ws:')+'/signal',accessKey:'oleaf-final-isolated-test-not-production-key'};
 web=await startPreviewWeb({root:process.env.OLEAF_FINAL_WEB_ROOT||path.join(root,'apps/web/dist'),signalUrl:config.signalUrl,port:0});
 ipcMain.handle('vila:pilot:config',()=>config);ipcMain.handle('oleaf:tray:status',()=>{});ipcMain.handle('vila:capture:clear',()=>{});
 owner=await makeWindow('oleaf-final-owner');w=owner;registerWindowPolicy({ipcMain:{handle:(name,handler)=>ipcMain.handle(name,(...args)=>{if(name==='vila:window:mini:authorize' && failMiniAuthorization)throw Error('Synthetic authorization failure');return handler(...args);})},window:owner,pageUrl:web.url,headless:true});ipcMain.removeHandler('vila:window:appearance');ipcMain.handle('vila:window:appearance',()=>{});await w.loadURL(web.url);await wait(`document.body.innerText.includes('Crie sua primeira sala')`,'owner ready');await dismissFirstHelp();
 await click('Nova sala');await wait(`!!document.querySelector('input[id$="-name"]')`,'create');
 if(process.env.OLEAF_TEST_LEGACY_SERVER) {
   await type('input[id$="-name"]','Sala no servidor antigo');await js(`document.querySelector('[role=dialog] form').requestSubmit()`);await wait(`!document.querySelector('[role=dialog]')&&!!document.querySelector('.o-player-controls')`,'legacy default create');check('Default room creation remains available on old server',true);
   await click('Salas');await menu();await click('Editar sala');await wait(`!!document.querySelector('input[id$="-name"]')`,'legacy edit');await type('input[id$="-name"]','Nome editado no antigo');await js(`document.querySelector('[role=dialog] form').requestSubmit()`);await wait(`!document.querySelector('[role=dialog]')&&document.querySelector('.of-card').innerText.includes('Nome editado')`,'legacy name edit');check('Name-only edit remains available on old server',true);
   await menu();await click('Editar sala');await wait(`!!document.querySelector('.of-room-colors')`,'legacy appearance');await click('Cor da sala: Verde');await js(`document.querySelector('[role=dialog] form').requestSubmit()`);await wait(`document.querySelector('[role=dialog]').innerText.includes('servidor de salas precisa ser atualizado')`,'honest shared appearance error');check('Unsupported shared appearance is reported rather than saved only locally',true);
   fs.writeFileSync(path.join(output,'legacy-result.json'),JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({legacy:true,passed:checks.length}));app.exit(0);return;
 }
 check('Room kind and capacity removed',await js(`!document.querySelector('[role=dialog]').innerText.includes('Tipo de sala')&&!document.querySelector('[role=dialog]').innerText.includes('Capacidade')`));
 check('Name and description precede the combined image editor',await js(`!!(document.querySelector('textarea').compareDocumentPosition(document.querySelector('.of-editor'))&Node.DOCUMENT_POSITION_FOLLOWING)`));
 check('Six room colors and custom palette',await js(`document.querySelectorAll('.of-room-swatch').length===6&&!!document.querySelector('button[aria-label="Cor personalizada da sala"]')`));
 await type('input[id$="-name"]','Sala compartilhada');await type('textarea','Identidade e entrada explícita');await upload('image');await upload('banner');await click('Cor da sala: Verde');await shot('01-editor');
 check('Icon centered vertically inside banner',await js(`(()=>{const a=document.querySelector('.of-edit-head').getBoundingClientRect(),b=document.querySelector('.of-edit-image').getBoundingClientRect();return Math.abs((a.top+a.bottom-b.top-b.bottom)/2)<2})()`));
 check('Pencils hidden when idle',await js(`getComputedStyle(document.querySelector('.of-edit-image>svg')).opacity==='0'`));
 await js(`document.querySelector('[role=dialog] form').requestSubmit()`);await wait(`!document.querySelector('[role=dialog]')&&!!document.querySelector('.o-player-controls')`,'created');await click('Salas');await wait(`!!document.querySelector('.of-card img')`,'room card');
 check('No ellipsis overlay',await js(`document.querySelectorAll('.of-dots').length===0`));
 await click('Abrir Sala compartilhada');await wait(`!!document.querySelector('.o-player-controls')&&!document.body.innerText.includes('PRÉVIA DA SALA')`,'connected card direct focus');
 check('Connected card opens room directly without a return gate',await js(`!document.querySelector('.o-media-sidebar')&&!document.body.innerText.includes('Voltar para a sala')`));await shot('02-sala-conectada');
 await click('Sala compartilhada');await wait(`!!document.querySelector('.o-player-controls')&&!document.querySelector('.o-room-preview')`,'connected sidebar focus');check('Connected sidebar opens directly',true);await click('Salas');await menu();
 check('Right menu opens at cursor and stays on screen',await js(`(()=>{const r=document.querySelector('.of-cursor-menu').getBoundingClientRect();return Math.abs(r.left-470)<3&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()`));await shot('03-menu');await click('Editar sala');await wait(`!!document.querySelector('.of-room-colors')`,'edit');await click('Cor personalizada da sala');await wait(`!!document.querySelector('.o-color-picker')`,'custom color');
 await js(`document.querySelector('.o-color-square').focus()`);owner.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});owner.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});await wait(`!document.querySelector('.o-color-picker')`,'inner Escape');check('Palette Escape leaves editor open',await js(`!!document.querySelector('.of-editor')`));await click('Cancelar');await wait(`!document.querySelector('[role=dialog]')`,'cancel');
 await menu();await click('Convidar');await wait(`!!document.querySelector('.v-invite-code input')`,'invite');const code=await js(`document.querySelector('.v-invite-code input').value`);await click('Pronto');await wait(`!document.querySelector('[role=dialog]')`,'close invite');
 guest=await makeWindow('oleaf-final-guest');w=guest;await w.loadURL(web.url);await wait(`document.body.innerText.includes('Crie sua primeira sala')`,'guest ready');await dismissFirstHelp();await click('Entrar com código');await wait(`!!document.querySelector('input[id$="-code"]')`,'code');await type('input[id$="-code"]',code);await js(`document.querySelector('[role=dialog] form').requestSubmit()`);await wait(`!document.querySelector('[role=dialog]')&&document.body.innerText.toLocaleLowerCase().includes('prévia da sala')`,'guest invitation preview');await wait(`!!document.querySelector('.o-preview-banner')&&!!document.querySelector('.o-room-preview .of-room-icon img')`,'identity before joining');check('Invitation reveals shared identity before joining',true);await click('Entrar na sala');await wait(`!document.body.innerText.toLocaleLowerCase().includes('prévia da sala')`,'guest explicit entry');await click('Salas');await wait(`document.querySelectorAll('.of-card img').length>=2`,'shared room assets');
 check('Guest receives actual icon and banner without owner local storage',await js(`!!document.querySelector('.of-card-head>.of-banner')&&!!document.querySelector('.of-card .of-room-icon img')`));check('Guest receives green',await js(`getComputedStyle(document.querySelector('.of-card')).borderTopColor.includes('126, 212, 145')`));await shot('04-convite-destinatario');await menu();check('Guest cannot edit room',await js(`!document.querySelector('.of-cursor-menu').innerText.includes('Editar sala')`));guest.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});await delay(200);
 w=owner;await menu();await click('Editar sala');await wait(`!!document.querySelector('.of-room-colors')`,'owner edit');await click('Cor da sala: Azul');await click('Editar banner');await click('Remover banner');await js(`document.querySelector('[role=dialog] form').requestSubmit()`);await wait(`!document.querySelector('[role=dialog]')`,'owner update');w=guest;await wait(`!document.querySelector('.of-card-head>.of-banner')&&getComputedStyle(document.querySelector('.of-card')).borderTopColor.includes('82, 141, 255')`,'shared edits');check('Edits/removal propagate to other client',true);
 w=owner;await click('Abrir Sala compartilhada');await wait(`!!document.querySelector('.o-player-controls')&&!document.querySelector('.o-room-preview')`,'owner direct focus');await click('Sair desta sala');await wait(`!!document.querySelector('.of-card')`,'owner left');await click('Abrir Sala compartilhada');await wait(`document.body.innerText.toLocaleLowerCase().includes('prévia da sala')`,'unjoined preview');check('Unjoined card previews without joining',await js(`document.body.innerText.includes('Entrar na sala')&&!document.querySelector('.o-media-sidebar')`));await shot('05-previa-antes-entrar');await click('Entrar na sala');await wait(`!document.body.innerText.toLocaleLowerCase().includes('prévia da sala')`,'explicit join');check('Explicit entry activates room without the removed media sidebar',await js(`!!document.querySelector('.o-player-controls')&&!document.querySelector('.o-media-sidebar')`));

 // Exercise real mini-window ownership with a synthetic video, never capture the desktop.
 ipcMain.handle('vila:capture:list',()=>[{id:'screen:test',name:'Fonte sintética',type:'screen',thumbnail:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='}]);
 ipcMain.handle('vila:capture:select',()=>{});
 await js(`navigator.mediaDevices.getDisplayMedia=async()=>{const c=document.createElement('canvas');c.width=320;c.height=180;const x=c.getContext('2d');x.fillStyle='#314859';x.fillRect(0,0,320,180);const stream=c.captureStream(0);stream.getVideoTracks()[0].requestFrame();window.__testCapture=stream;return stream;};void 0`);
 await click('Compartilhar tela');await click('Telas');await wait(`!!document.querySelector('.o-source-tile')`,'synthetic picker');await js(`document.querySelector('.o-source-tile').click()`);await wait(`!!document.querySelector('.o-source-summary')`,'source advances');await click('Transmitir');await wait(`!document.querySelector('[role=dialog]')&&!!document.querySelector('.o-video-tile video')`,'capture confirmation');
 check('Source confirmation closes picker and displays the video',true);
 if(process.env.OLEAF_OPTIMIZATION_TEST==='1'){
   failMiniAuthorization=true;await click('Abrir mini player');await wait(`document.querySelector('.v-toast')?.textContent.includes('autorizar o mini player')`,'mini error feedback');
   await click('Fechar aviso');await wait(`!document.querySelector('.v-toast')`,'mini error dismissed');check('Mini authorization error is dismissible without stopping capture',await js(`window.__testCapture.getVideoTracks()[0].readyState==='live'`));failMiniAuthorization=false;
 }
 // Windows does not reliably report the native z-order of a never-shown window.
 // The desktop policy suite checks the topmost request; this hidden integration
 // checks ownership, actual media transfer, geometry and return without capture loss.
 await click('Abrir mini player');let child;for(let n=0;n<150;n++){child=BrowserWindow.getAllWindows().find(v=>v!==owner&&v!==guest);if(child)break;await delay(30)}check('Mini opens one independent owned window',!!child);
 for(let n=0;n<100;n++){if(await child.webContents.executeJavaScript(`!!document.querySelector('.o-mini-player video')`))break;await delay(30)}
 check('Mini has no permanent header or footer',await child.webContents.executeJavaScript(`getComputedStyle(document.querySelector('.o-mini-title')).opacity==='0'&&getComputedStyle(document.querySelector('.o-mini-controls')).opacity==='0'`));
 check('Mini window matches the video aspect without reserved chrome',Math.abs(child.getBounds().width/child.getBounds().height-16/9)<.02);
 if(process.env.OLEAF_MINI_TEST==='1'){
  const runMini=code=>child.webContents.executeJavaScript(code,true);
  // A never-shown native window pauses CSS transition timelines. Exercise the
  // supported reduced-motion state when checking exact hover opacity here.
  await runMini(`document.documentElement.classList.add('no-anim');void 0`);
  check('Mini owns only its CSP-compatible minimal stylesheet',await runMini(`document.querySelectorAll('link[rel=stylesheet]').length===1&&document.querySelectorAll('style').length===0`));
  check('Mini video fills the whole viewport with no reserved chrome',await runMini(`(()=>{const r=document.querySelector('video').getBoundingClientRect();return r.x===0&&r.y===0&&Math.abs(r.width-innerWidth)<1&&Math.abs(r.height-innerHeight)<1&&getComputedStyle(document.body).margin==='0px'})()`));
  fs.writeFileSync(path.join(output,'11-mini-video.png'),(await child.webContents.capturePage()).toPNG());
  const before=child.getBounds();
  const pointer=async(type,x,y)=>runMini(`document.querySelector('video').dispatchEvent(new PointerEvent(${JSON.stringify(type)},{bubbles:true,pointerType:'mouse',pointerId:1,button:0,screenX:${x},screenY:${y}}));void 0`);
  await pointer('pointerover',before.x+150,before.y+130);await delay(180);
  check('Pointer over the video reveals floating controls',await runMini(`getComputedStyle(document.querySelector('.o-mini-title')).opacity==='1'`));
  fs.writeFileSync(path.join(output,'12-mini-controls.png'),(await child.webContents.capturePage()).toPNG());
  await pointer('pointerdown',before.x+150,before.y+130);
  await pointer('pointermove',before.x+180,before.y+150);await delay(160);
  await pointer('pointerup',before.x+180,before.y+150);await delay(120);
  const after=child.getBounds();
  check('Dragging the actual video moves the owned native window',Math.abs(after.x-before.x-30)<=2&&Math.abs(after.y-before.y-20)<=2);
  await pointer('pointerout',before.x-10,before.y-10);await delay(180);
  check('Leaving the video hides all floating controls',await runMini(`getComputedStyle(document.querySelector('.o-mini-title')).opacity==='0'&&getComputedStyle(document.querySelector('.o-mini-controls')).opacity==='0'`));
  await runMini(`document.querySelector('.o-mini-player').dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}));window.dispatchEvent(new Event('blur'));void 0`);await delay(180);
  check('Losing window focus hides controls without stopping capture',await runMini(`document.querySelector('.o-mini-player').dataset.controls==='false'&&document.querySelector('video').srcObject.getVideoTracks()[0].readyState==='live'`));
  check('Mini has no native shadow',child.hasShadow()===false);
  const still=child.getBounds();
  await runMini(`(()=>{const b=document.querySelector('button');for(const [type,x,y]of [['pointerdown',100,100],['pointermove',140,130],['pointerup',140,130]])b.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:4,button:0,screenX:x,screenY:y}));})()`);
  check('Mini controls do not start window dragging',JSON.stringify(child.getBounds())===JSON.stringify(still));
  await runMini(`document.querySelector('[title="Voltar para OLeaf"]').click();void 0`);
  await wait(`!!document.querySelector('.o-video-tile video')`,'mini return button');
  check('Mini return button closes its window and keeps capture live',child.isDestroyed()&&await js(`window.__testCapture.getVideoTracks()[0].readyState==='live'`));
  await click('Abrir mini player');for(let n=0;n<100;n++){child=BrowserWindow.getAllWindows().find(v=>v!==owner&&v!==guest);if(child&&await child.webContents.executeJavaScript(`!!document.querySelector('video')`))break;await delay(30);}
 }

 await click('Abrir mini player');await wait(`!!document.querySelector('.o-video-tile video')`,'mini toggle return');await delay(200);check('Second mini click returns video and closes popup',BrowserWindow.getAllWindows().length===2);check('Mini transfer preserves original capture',await js(`window.__testCapture.getVideoTracks()[0].readyState==='live'`));
 if(process.env.OLEAF_OPTIMIZATION_TEST==='1'){
   await js(`Object.defineProperty(navigator.mediaDevices,'enumerateDevices',{configurable:true,value:async()=>[{kind:'videoinput',deviceId:'',label:''},{kind:'videoinput',deviceId:'fixture-camera',label:'Câmera de teste'}]});void 0`);
   await click('Opções da câmera');await wait(`!!document.querySelector('.o-camera-menu')`,'camera options');
   check('Actual app pins camera options to its toolbar state',await js(`document.querySelector('.o-stage').dataset.menuOpen==='true'&&document.querySelector('.o-camera-options').getAttribute('aria-expanded')==='true'`));
   await delay(1900);check('Camera options keep toolbar visible after inactivity',await js(`getComputedStyle(document.querySelector('.o-player-controls')).visibility==='visible'`));
   check('Camera inventory has one selected choice despite redacted devices',await js(`document.querySelectorAll('.o-camera-menu [aria-checked=true]').length===1`));
   check('Camera menu does not overlap its visible trigger',await js(`(()=>{const m=document.querySelector('.o-camera-menu').getBoundingClientRect(),b=document.querySelector('.o-camera-options').getBoundingClientRect();return m.bottom<=b.top-4})()`));
   await shot('10-opcoes-camera');await click('Opções da câmera');await wait(`!document.querySelector('.o-camera-menu')`,'camera options toggle dismissal');
   check('Camera options toggle closes without stopping screen capture',await js(`window.__testCapture.getVideoTracks()[0].readyState==='live'`));
   await js(`document.querySelector('.o-stage').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:400,clientY:200}))`);
   await wait(`!!document.querySelector('.o-player-menu details')`,'context diagnostics menu');
   await js(`document.querySelector('.o-player-menu details').open=true`);
   await wait(`document.querySelector('.o-diagnostics')?.textContent.includes('Última medição:')`,'bounded diagnostic interval');
   check('Diagnostics identify actual local capture and interval timing',await js(`document.querySelector('.o-diagnostics').textContent.includes('320 × 180')&&document.querySelector('.o-diagnostics').textContent.includes('Taxa configurada da fonte')`));
   await js(`navigator.clipboard.writeText=async text=>{window.__copiedReport=JSON.parse(text)};void 0`);await click('Copiar relatório');
   check('Copied diagnostics use the new version, safe capture settings and explicit upload budget',await js(`window.__copiedReport.version===${JSON.stringify(require('../package.json').version)}&&window.__copiedReport.localSources[0].capture.width===320&&window.__copiedReport.localSources[0].uploadBudget.aggregateMbps===window.__copiedReport.localSources[0].requested.bitrate*window.__copiedReport.connections.length&&!JSON.stringify(window.__copiedReport).includes('deviceId')`));
   if(process.env.OLEAF_MINI_TEST==='1')check('Local diagnostics contain measured capture and playback FPS independently of configured rate',await js(`(()=>{const s=window.__copiedReport.localSources[0].measured;return s.method==='track-processor'&&s.sampleDurationMs>=800&&Number.isFinite(s.capturedFps)&&Number.isFinite(s.displayedFps)})()`));
   await shot('09-diagnostico');
   await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);
 }

 if(process.env.OLEAF_SELF_PREVIEW_TEST==='1'){
  w=guest;await click('Abrir Sala compartilhada');await wait(`!!document.querySelector('.o-player-controls')`,'guest focused call');
  await js(`navigator.mediaDevices.getDisplayMedia=async()=>{const c=document.createElement('canvas');c.width=320;c.height=180;const x=c.getContext('2d');const stream=c.captureStream(0),track=stream.getVideoTracks()[0];let frame=0;window.__selfPreviewTimer=setInterval(()=>{x.fillStyle=frame++%2?'#124a39':'#245c72';x.fillRect(0,0,320,180);track.requestFrame();},120);window.__guestCapture=stream;return stream;};void 0`);
  await click('Compartilhar tela');await click('Telas');await wait(`!!document.querySelector('.o-source-tile')`,'guest source');await js(`document.querySelector('.o-source-tile').click()`);await wait(`!!document.querySelector('.o-source-summary')`,'guest source advances');await click('Transmitir');await wait(`!document.querySelector('[role=dialog]')`,'guest sharing');
  w=owner;await wait(`!!document.querySelector('.o-stream-preview:not([data-source-id="local-screen"])>button')`,'remote share arrives');
  await js(`document.querySelector('.o-stream-preview:not([data-source-id="local-screen"])>button').click()`);
  await wait(`!!document.querySelector('.o-stream-preview[data-source-id="local-screen"] .o-hide-self-preview')`,'self preview beside remote');
  const remoteId=await js(`document.querySelector('.o-videos.focus video').srcObject.id`);
  check('Watching remote video retains a separate local thumbnail',await js(`document.querySelectorAll('.o-stream-strip video').length===1`));
  await shot('13-self-preview-visible');
  await js(`document.querySelector('.o-stream-preview[data-source-id="local-screen"]>button').focus();void 0`);
  check('Self-preview hide button is keyboard reachable and fits its thumbnail',await js(`(()=>{const b=document.querySelector('.o-hide-self-preview'),r=b.getBoundingClientRect(),p=b.parentElement.getBoundingClientRect();return getComputedStyle(b).visibility==='visible'&&r.width===26&&r.height===26&&r.right<=p.right&&r.top>=p.top})()`));
  await shot('15-self-preview-control');
  await click('Ocultar minha prévia');await wait(`!document.querySelector('.o-stream-preview[data-source-id="local-screen"]')`,'self preview hides');
  check('Hiding self preview removes its player without stopping the original capture',await js(`window.__testCapture.getVideoTracks()[0].readyState==='live'&&!document.querySelector('.o-stream-strip')&&document.querySelector('.o-videos.focus video').srcObject.id===${JSON.stringify(remoteId)}`));
  check('Hidden self preview preference persists',await js(`JSON.parse(localStorage.getItem('vila.communication.preview.preferences.v1')).showSelfPreview===false`));
  await shot('14-self-preview-hidden');
  await js(`document.querySelector('.o-videos.focus .o-video-tile').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:500,clientY:200}))`);
  await click('Mostrar minha prévia');await wait(`!!document.querySelector('.o-stream-preview[data-source-id="local-screen"] video')`,'restore self preview');
  check('Context menu restores self preview without changing the selected remote stream',await js(`document.querySelector('.o-videos.focus video').srcObject.id===${JSON.stringify(remoteId)}&&JSON.parse(localStorage.getItem('vila.communication.preview.preferences.v1')).showSelfPreview===true`));
  await click('Ocultar minha prévia');await click('Configurações');await click('Mostrar minhas miniaturas');await click('Salas');await click('Abrir Sala compartilhada');await wait(`!!document.querySelector('.o-stream-preview[data-source-id="local-screen"] video')`,'settings restores thumbnail');
  check('Settings restore self preview while both streams remain live',await js(`window.__testCapture.getVideoTracks()[0].readyState==='live'&&document.querySelector('.o-videos.focus video').srcObject.id===${JSON.stringify(remoteId)}`));
 }
 await click('1 sala conectada');await wait(`!!document.querySelector('.of-connected-panel')`,'connected panel');check('Single connected room has no oversized search field',await js(`!document.querySelector('.of-connected-panel input')&&!!document.querySelector('.of-connected-name')`));await shot('07-conectadas');await js(`document.querySelector('.of-connected-trigger').click()`);await delay(180);
 await click('Configurações');await click('Mostrar estatísticas da transmissão');await click('Salas');await click('Abrir Sala compartilhada');await wait(`!!document.querySelector('.o-stage-info')`,'stats preference');check('Stats preference controls only the optional overlay',await js(`!document.querySelector('.o-video-label')&&JSON.parse(localStorage.getItem('vila.communication.preview.preferences.v1')).showStats===true`));await shot('08-estatisticas');
 await click('Configurações');await click('Mostrar estatísticas da transmissão');await click('Créditos');await wait(`!!document.querySelector('.o-photo-back')`,'credits');check('Credits use real forest background and sunglasses verso',await js(`getComputedStyle(document.querySelector('.o-credits-modal')).backgroundImage.includes('credits-forest')&&document.querySelector('.o-photo-back').src.includes('credits-sunglasses')`));check('Credits retain visual attribution without pause/technical panel',await js(`document.querySelector('.o-credits-modal').innerText.includes('visual: mkrbv')&&!document.querySelector('.o-credits-modal').innerText.includes('Pausar animação')`));await shot('06-creditos');
 check('No renderer errors',errors.length===0);fs.writeFileSync(path.join(output,'resultado.json'),JSON.stringify({checks,errors,syntheticImages:true},null,2));console.log(JSON.stringify({passed:checks.length,output}));app.exit(0);
})().catch(error=>{fs.writeFileSync(path.join(output,'falha.json'),JSON.stringify({error:String(error.stack),checks,errors},null,2));console.error(error);app.exit(1)});
app.on('will-quit',()=>{owner?.destroy();guest?.destroy();void web?.close();void pilot?.close()});setTimeout(()=>app.exit(2),100000).unref();
