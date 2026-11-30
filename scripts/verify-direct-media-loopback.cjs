'use strict';
// From the repository root: node scripts/verify-direct-media-loopback.cjs [report.json]
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const reportPath = path.resolve(process.argv[2] || path.join(root, '.risk/connection-local.json'));
const fixtureRoot = path.join(root, '.risk');
const {spawn} = require('node:child_process');

if (process.versions.electron) {
  runElectron().catch(() => require('electron').app.exit(1));
} else {
  launch().catch(error => { console.error(error.message); process.exitCode = 1; });
}

async function launch() {
  fs.mkdirSync(fixtureRoot, {recursive:true});
  const profile = fs.mkdtempSync(path.join(fixtureRoot, 'direct-media-test-'));
  try {
    const exe = require(require.resolve('electron', {paths:[path.join(root,'apps/desktop')]}));
    const env = {...process.env, OLEAF_TEST_DIRECTORY:profile};
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(exe, [__filename, reportPath], {env, windowsHide:true, stdio:['ignore','pipe','pipe']});
    // Permit only our stage labels on stdout. Chromium or third-party libraries
    // may include endpoint details in their debugging messages.
    require('node:readline').createInterface({input:child.stdout}).on('line', line => {
      if (/^CHECK [a-zA-Z0-9 -]+$/.test(line)) console.log(line);
    });
    child.stderr.resume();
    const guard = setTimeout(() => child.kill(), 250000);
    try { process.exitCode = await new Promise((resolve,reject) => {
      child.once('error',reject); child.once('exit',code=>resolve(code ?? 1));
    }); } finally { clearTimeout(guard); }
  } finally {
    const actual = fs.realpathSync(profile);
    if (path.dirname(actual) !== fs.realpathSync(fixtureRoot) || !path.basename(actual).startsWith('direct-media-test-')) throw Error('Unexpected test profile location');
    fs.rmSync(actual,{recursive:true,force:true,maxRetries:12,retryDelay:250});
  }
}

// These functions run in the main world before the production entry point.
function instrument() {
  const peers = window.__mediaTestPeers = [];
  window.RTCPeerConnection = new Proxy(window.RTCPeerConnection, {construct(Target,args,newTarget) {
    const pc = Reflect.construct(Target,args,newTarget); peers.push(pc); return pc;
  }});
  // Read the receive-side production Web Audio graph alongside its existing
  // output. The analyser has no output connection and creates no extra sound.
  window.__mediaTestMeters=[];
  const createSource=AudioContext.prototype.createMediaStreamSource;
  AudioContext.prototype.createMediaStreamSource=function(stream) {
    const node=createSource.call(this,stream);
    const analyzer=this.createAnalyser();analyzer.fftSize=1024;
    node.connect(analyzer);window.__mediaTestMeters.push({analyzer,stream});return node;
  };
  Object.defineProperty(navigator, 'clipboard', {value:{
    writeText:async text=>{window.__mediaTestCopied=text;}
  }});
  navigator.mediaDevices.getDisplayMedia = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320; canvas.height = 180;
    const painter = canvas.getContext('2d');
    let frame = 0;
    function paint() {
      painter.fillStyle = '#224458'; painter.fillRect(0,0,320,180);
      painter.fillStyle = '#eee'; painter.fillRect((frame++ * 8) % 280,48,40,40);
    }
    paint();
    const stream = canvas.captureStream(12);
    const timer = setInterval(() => {
      if(stream.getVideoTracks()[0]?.readyState === 'live') paint(); else clearInterval(timer);
    }, 84);
    return stream;
  };
}

async function readStats() {
  const rows = [];
  for (const pc of window.__mediaTestPeers) {
    if (pc.connectionState !== 'connected') continue;
    const stats = await pc.getStats();
    const row = {frames:0,videoBytes:0,audioBytes:0,energy:0,sourceEnergy:0,meterRms:0,meterHz:0,codec:null,local:null,remote:null};
    for (const r of stats.values()) {
      if (r.type === 'transport' && r.selectedCandidatePairId) {
        const pair = stats.get(r.selectedCandidatePairId);
        row.local = stats.get(pair?.localCandidateId)?.candidateType;
        row.remote = stats.get(pair?.remoteCandidateId)?.candidateType;
      }
      if (r.type === 'media-source' && r.kind==='audio') row.sourceEnergy += r.totalAudioEnergy || 0;
      if (r.type !== 'inbound-rtp') continue;
      if(r.kind === 'video') { row.frames += r.framesDecoded || 0; row.videoBytes += r.bytesReceived || 0; }
      if(r.kind === 'audio') {
        row.audioBytes += r.bytesReceived || 0; row.energy += r.totalAudioEnergy || 0;
        row.codec = stats.get(r.codecId)?.mimeType;
      }
    }
    const audioIds=pc.getReceivers().filter(rx=>rx.track?.kind==='audio').map(rx=>rx.track.id);
    for(const {analyzer,stream} of window.__mediaTestMeters) {
      if(!stream.getAudioTracks().some(t=>audioIds.includes(t.id)))continue;
      const samples=new Float32Array(analyzer.fftSize);analyzer.getFloatTimeDomainData(samples);
      const rms=Math.sqrt(samples.reduce((sum,v)=>sum+v*v,0)/samples.length);
      if(rms<=row.meterRms)continue;
      row.meterRms=rms;
      const bins=new Float32Array(analyzer.frequencyBinCount);analyzer.getFloatFrequencyData(bins);
      row.meterHz=bins.indexOf(Math.max(...bins))*analyzer.context.sampleRate/analyzer.fftSize;
    }
    rows.push(row);
  }
  return rows;
}

async function runElectron() {
  const {app, BrowserWindow, ipcMain} = require('electron');
  const {startDirectRuntime} = require('../apps/desktop/preview-direct.cjs');
  const {startPreviewWeb} = require('../apps/desktop/preview-web.cjs');
  const {registerDirectIPC} = require('../apps/desktop/preview-direct-ipc.cjs');
  const {registerWindowPolicy} = require('../apps/desktop/preview.cjs');
  const dir = fs.realpathSync(process.env.OLEAF_TEST_DIRECTORY);
  assert.equal(path.dirname(dir),fs.realpathSync(fixtureRoot));
  app.setPath('userData',dir);
  app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
  app.on('window-all-closed',()=>{});
  const builtWeb=path.resolve(process.env.OLEAF_TEST_DIST || path.join(root,'apps/web/dist'));
  const crypto=require('node:crypto');
  const entry=fs.readFileSync(path.join(builtWeb,'preview.html'),'utf8').match(/src=["'](?:\.\/|\/)?(assets\/preview-[^"']+\.js)["']/)?.[1];
  assert.ok(entry && /^assets\/preview-[\w-]+\.js$/.test(entry),'Expected built preview entry');
  const renderer={file:path.basename(entry),sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(builtWeb,entry))).digest('hex')};
  const roles = [], handlers = new Map();
  const report = {version:JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version,renderer,scope:'same Windows PC, separate windows/origins/native profiles',started:new Date().toISOString(),stages:{},fixtures:'animated canvas; native PCM IPC fixture, stereo 48 kHz; muted outputs',externalTwoPC:'pending'};
  let stage = 'startup';
  function save() {
    fs.mkdirSync(path.dirname(reportPath),{recursive:true});
    fs.writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');
  }
  function start(label) {
    stage = label; report.stages[stage]={status:'running'}; save(); console.log('CHECK '+stage);
  }
  function pass(details={}) { report.stages[stage] = {status:'passed',...details}; save(); }
  const guard=setTimeout(()=>{report.stages[stage]={status:'failed',reason:'global deadline'};save();app.exit(1);},230000);
  const sleep = ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const js = (role,fn,...args)=>role.window.webContents.executeJavaScript('('+String(fn)+')('+args.map(x=>JSON.stringify(x)).join(',')+')',true);
  async function wait(read, label, timeout=7000) {
    const until=Date.now()+timeout;
    do {const result=await read();if(result)return result;await sleep(140);} while(Date.now()<until);
    throw Error('Timeout '+label);
  }
  async function action(role,label) {
    const before=await js(role,()=>document.querySelector('.first-use-card')?.dataset.step);
    await wait(()=>js(role, label=>{
      const b=[...document.querySelectorAll('button:not(:disabled)')].find(b=>b.textContent.trim()===label || b.getAttribute('aria-label')===label || (label==='Salas' && b.closest('nav') && b.textContent.trim().startsWith('Salas')));
      if(!b)return false;b.click();return true;
    },label),'button '+label);
    if(before!==undefined&&['Avançar','Voltar','Entrar no OLeaf','Vamos começar'].includes(label))
      await wait(()=>js(role,step=>document.querySelector('.first-use-card')?.dataset.step!==step,before),'tour transition');
    await sleep(160);
  }
  const element=(role,selector)=>wait(()=>js(role,s=>!!document.querySelector(s),selector),'UI element');
  async function field(role,selector,value) {
    await element(role,selector);
    await js(role,(selector,value)=>{
      const field=document.querySelector(selector);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,value);
      field.dispatchEvent(new Event('input',{bubbles:true}));
    },selector,value);
  }
  async function context(role,selector) {
    await element(role,selector);
    await js(role,s=>{document.querySelector(s).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:40,clientY:60}));},selector);
  }
  function router(role) {
    return {handle(channel,fn) {
      let routes=handlers.get(channel);
      if(!routes) {
        routes=new Map(); handlers.set(channel,routes);
        ipcMain.handle(channel,(event,...args)=>{
          const entry=routes.get(event.sender.id);
          if(!entry || event.senderFrame!==event.sender.mainFrame || event.senderFrame.url!==entry.role.web.url)throw Error('Unexpected sender');
          return entry.fn(event,...args);
        });
      }
      routes.set(role.window.webContents.id,{role,fn});
    }};
  }
  function stopAudio(role) {clearInterval(role.timer); role.timer=null;}
  function configureAudio(role,ipc) {
    const id='fixture-'+role.label;
    ipc.handle('vila:audio:list',()=>[]);
    ipc.handle('vila:audio:start',(_e,route)=>{
      assert.equal(route.mode,'all'); return {id,channels:2,sampleRate:48000};
    });
    ipc.handle('vila:audio:commit',(_e,session)=>{
      assert.equal(session,id);stopAudio(role);
      let packet=0;
      const tone=new Float32Array(960*2);
      const freq=role.label==='A'?400:650;
      for(let i=0;i<960;i++) tone[2*i]=tone[2*i+1]=.16*Math.sin(2*Math.PI*freq*i/48000);
      role.timer=setInterval(()=>{
        if(role.window.isDestroyed())return stopAudio(role);
        role.window.webContents.send('vila:audio:chunk',{id,sequence:packet++,samples:new Uint8Array(tone.buffer)});
      },20);
    });
    ipc.handle('vila:audio:stop',()=>stopAudio(role));
  }
  ipcMain.on('vila:audio:ack',(event,packet)=>{
    const role=roles.find(r=>r.window && !r.window.isDestroyed() && r.window.webContents===event.sender);
    if(role && event.senderFrame===event.sender.mainFrame && event.senderFrame.url===role.web.url && packet.id==='fixture-'+role.label)role.acks++;
  });
  function point(message){report.activity=message;save();}
  async function mount(role) {
    point('new window '+role.label);
    role.window=new BrowserWindow({show:false,skipTaskbar:true,width:1100,height:760,webPreferences:{
      sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,offscreen:true,
      partition:'test-'+role.label,preload:path.join(root,'apps/desktop/preview-preload.cjs')
    }});
    const wc=role.window.webContents;
    wc.setAudioMuted(true); const ipc=router(role);
    ipc.handle('vila:pilot:config',()=>role.runtime.config);
    ipc.handle('oleaf:tray:status',()=>{});
    registerDirectIPC(ipc,()=>role.window,()=>role.web.url,role.runtime);
    registerWindowPolicy({ipcMain:ipc,window:role.window,pageUrl:role.web.url,headless:true,openExternal:async()=>{throw Error('Unexpected link');},
      writeInvitation:text=>{void wc.executeJavaScript('window.__mediaTestCopied='+JSON.stringify(text));}});
    ipc.handle('vila:capture:list',()=>[{id:'screen:fixture',name:'Fonte sintética',type:'screen',thumbnail:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='}]);
    ipc.handle('vila:capture:select',()=>{}); ipc.handle('vila:capture:clear',()=>{});
    configureAudio(role,ipc);
    point('preload preparation '+role.label);
    await role.window.loadURL('about:blank');
    wc.debugger.attach('1.3');
    await wc.debugger.sendCommand('Page.enable');
    await wc.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument',{source:'('+instrument.toString()+')()'});
    point('loading web '+role.label);
    await role.window.loadURL(role.web.url);
  }
  async function openRole(label) {
    const role={label,acks:0};roles.push(role);
    point('native runtime '+label);
    role.runtime=await startDirectRuntime({profilePath:path.join(dir,'native-'+label),host:'127.0.0.1',advertisedHosts:['203.0.113.77']});
    role.web=await startPreviewWeb({root:builtWeb,port:0,direct:true,signalUrl:role.runtime.config.signalUrl});
    await mount(role);
    point('tour '+label);
    await action(role,'Pular abertura');await element(role,'.first-use-card');
    const nextLabel=await js(role,()=>document.querySelector('.first-use-card button.primary')?.textContent.trim());
    assert.ok(['Vamos começar','Avançar'].includes(nextLabel));await action(role,nextLabel);
    await field(role,'#tour-name','Teste '+label);await action(role,'Avançar');
    await wait(()=>js(role,()=>document.querySelector('.first-use-card h1')?.textContent==='Seu espaço começa aqui'),'tour name');
    for(let i=0;i<5;i++)await action(role,'Avançar');
    await action(role,'Entrar no OLeaf');
    await element(role,'.oleaf-home');
    return role;
  }
  const members=(r)=>js(r,()=>[...document.querySelectorAll('.v-call-members>.v-member')].map(m=>({id:m.dataset.motionId,name:m.querySelector('span:last-child')?.firstChild?.textContent || m.innerText})));
  const card=name=>'.of-card-open[aria-label="Abrir '+name+'"]';
  const remoteTile='.o-video-tile:not([data-source-id^="local-"])';
  async function makeRoom(role,name) {
    await action(role,'Salas');await action(role,'Nova sala');
    await field(role,'.v-room-form input',name);await action(role,'Criar sala');await element(role,card(name));
    assert.ok(await js(role,s=>!document.querySelector(s).closest('.of-card').classList.contains('is-joined'),card(name)),'created room unexpectedly joined');
    await js(role,()=>{delete window.__mediaTestCopied;});
    await context(role,card(name));await action(role,'Copiar convite');
    const published=await wait(()=>js(role,()=>window.__mediaTestCopied||''),'copy before first entry',25000);
    assert.match(published,/^[A-HJ-NP-Z2-9]{8}$/);
    assert.ok(await js(role,s=>!document.querySelector(s).closest('.of-card').classList.contains('is-joined'),card(name)),'copying an invitation joined the room');
    await action(role,'Abrir '+name);await action(role,'Entrar na sala');
    await wait(async()=>(await members(role)).length===1,'explicit membership');
    return {copiedBeforeFirstEntry:true,shortCodeCharacters:published.length};
  }
  async function copyShort(role,name) {
    await action(role,'Salas');
    await js(role,()=>{delete window.__mediaTestCopied;});
    await context(role,card(name));await action(role,'Copiar convite');
    const code=await wait(()=>js(role,()=>window.__mediaTestCopied || ''),'short code publication',25000);
    assert.match(code,/^[A-HJ-NP-Z2-9]{8}$/);
    await action(role,'Abrir '+name);return code;
  }
  async function join(role,code) {
    await action(role,'Início');await field(role,'.home-invitation input',code);await action(role,'Entrar');
    await wait(()=>js(role,()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Entrar na sala')),'short code lookup',30000);
    await action(role,'Entrar na sala');
  }
  async function both(a,b) {
    const rows=await wait(async()=>{
      const [aRows,bRows]=await Promise.all([members(a),members(b)]);
      return aRows.length===2 && bRows.length===2 && new Set(aRows.map(m=>m.id)).size===2 &&
        aRows.every(m=>bRows.some(n=>n.id===m.id)) && aRows;
    },'two matching participant lists',18000);
    return rows.map(r=>r.id).sort();
  }
  async function listen(role) {
    await element(role,remoteTile+' video');
    await js(role,s=>{const tile=document.querySelector(s);if(!tile.classList.contains('chosen'))tile.click();},remoteTile);
    await js(role,s=>document.querySelector(s+' button[aria-label="Volume da transmissão"]').click(),remoteTile);
    await wait(()=>js(role,s=>{
      const panel=document.querySelector(s+' [aria-label="Som da transmissão"][data-open="true"]');
      if(!panel)return false;
      const button=[...panel.querySelectorAll('button')].find(b=>b.textContent.trim()==='Ouvir áudio');
      button?.click(); return true;
    },remoteTile),'receiver volume control');
    await js(role,s=>document.querySelector(s+' button[aria-label="Volume da transmissão"]').click(),remoteTile);
  }
  async function share(role) {
    await action(role,'Compartilhar tela');await action(role,'Telas');await action(role,'Fonte sintética');
    await element(role,'input[aria-label="Compartilhar áudio"]');
    await js(role,()=>{const control=document.querySelector('input[aria-label="Compartilhar áudio"]');if(!control.checked)control.click();});
    await action(role,'Transmitir');
    await element(role,'.o-video-tile[data-source-id="local-screen"] video');
    await wait(()=>role.acks>0,'PCM acknowledgements');
  }
  const stats=role=>js(role,readStats);
  async function sample(role,timeout=14000) {
    return wait(async()=>{
      const rows=await stats(role);
      return rows.find(r=>r.frames>0 && r.audioBytes>0 && (r.energy>0 || (r.meterRms>.003 && Math.abs(r.meterHz-(role.label==='B'?400:650))<65)) && r.videoBytes>0);
    },'received decoded video and non-silent audio',timeout);
  }
  async function measure(role,timeout) {
    const first=await sample(role,timeout);
    await sleep(1200);
    const last=await wait(async()=>{
      const current=await sample(role,timeout);
      return current.frames>first.frames && (current.energy>first.energy || current.meterRms>.003 && Math.abs(current.meterHz-(role.label==='B'?400:650))<65) && current.audioBytes>first.audioBytes && current.videoBytes>first.videoBytes && current;
    },'media counter growth',7000);
    assert.ok(last.local && last.remote && last.local!=='relay' && last.remote!=='relay');
    assert.equal(last.codec?.toLowerCase(),'audio/opus');
    return {first,last};
  }
  async function tryMediaRecovery(receiver,other) {
    // Close only a connected media PeerConnection that currently has an inbound
    // video track. Keep PeerJS data tunnels and the signalling service alive.
    const closed=await js(receiver,()=>{
      const pcs=window.__mediaTestPeers.filter(pc=>pc.connectionState==='connected' && pc.getReceivers().some(r=>r.track?.kind==='video'));
      for(const pc of pcs)pc.close();return pcs.length;
    });
    assert.ok(closed>0);
    const since=Date.now();
    const videoBack=()=>wait(async()=>(await stats(receiver)).some(s=>s.frames>0 && s.videoBytes>0),'reconnected video',12000);
    let recovery='automatic';
    try {await videoBack();}catch(error){
      if(process.env.OLEAF_REQUIRE_AUTOMATIC_RECOVERY==='1')throw error;
      await context(receiver,'.o-stage');await action(receiver,'Reconectar mídia');
      recovery='manual: Reconectar mídia';await videoBack();
    }
    const videoReturnedMs=Date.now()-since;
    await listen(receiver);await listen(other);
    return {closed,recovery,videoReturnedMs,...await measure(receiver,14000)};
  }
  function disposeWindow(role) {
    stopAudio(role);
    if(!role.window || role.window.isDestroyed())return;
    for(const routes of handlers.values())routes.delete(role.window.webContents.id);
    role.window.destroy();
  }
  async function checkToolbar(role) {
    const read=()=>js(role,()=>{
      const stage=document.querySelector('.o-stage')?.getBoundingClientRect();
      const node=document.querySelector('.o-player-controls'),controls=node?.getBoundingClientRect();
      const source=document.querySelector('.o-video-tile.chosen .o-source-controls')?.getBoundingClientRect();
      return stage&&controls?{bottom:stage.bottom-controls.bottom,horizontal:Math.abs((stage.left+stage.right-controls.left-controls.right)/2),
        sourceAxis:source?Math.abs((source.top+source.bottom-controls.top-controls.bottom)/2):null,
        cssBottom:getComputedStyle(node).bottom,transform:getComputedStyle(node).transform}:null;
    });
    await js(role,()=>document.querySelector('.o-stage').dispatchEvent(new PointerEvent('pointermove',{bubbles:true})));
    await sleep(400);
    const normal=await read();report.stages[stage].geometry={normal};save();
    assert.ok(normal&&Math.abs(normal.bottom-14)<2&&normal.horizontal<2);
    assert.ok(normal.sourceAxis!==null&&normal.sourceAxis<5);
    role.window.setSize(900,620);await sleep(400);
    const compact=await read();report.stages[stage].geometry.compact=compact;save();
    assert.ok(compact&&Math.abs(compact.bottom-14)<2&&compact.horizontal<2);
    role.window.setSize(1100,760);await sleep(350);
    await js(role,()=>document.querySelector('.o-stage').requestFullscreen());
    await wait(()=>js(role,()=>!!document.fullscreenElement),'stage fullscreen');
    await js(role,()=>document.querySelector('.o-stage').dispatchEvent(new PointerEvent('pointermove',{bubbles:true})));
    await sleep(400);
    const fullscreen=await read();report.stages[stage].geometry.fullscreen=fullscreen;save();
    assert.ok(fullscreen&&Math.abs(fullscreen.bottom-14)<2&&fullscreen.horizontal<2&&fullscreen.sourceAxis!==null&&fullscreen.sourceAxis<5);
    await js(role,()=>document.exitFullscreen());await sleep(300);
    const picture=await role.window.webContents.capturePage();
    fs.writeFileSync(path.join(path.dirname(reportPath),'toolbar-layout.png'),picture.toPNG());
    return {normal,compact,fullscreen};
  }
  async function check(label,work) {
    start(label);
    try {let timer;
      try {
        const promise=work();
        const details=await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timeout stage deadline')),45000);})]);
        pass(details);
      } finally {clearTimeout(timer);}}
    catch(error) {
      // Do not serialize DOM text, signalling frames, invitations or SDP.
      const reason=error.message?.startsWith('Timeout ')?error.message.slice(0,100):error.name==='AssertionError'?'assertion failed':'operation failed';
      report.stages[label]={...report.stages[label],status:'failed',reason};
      if(label.includes('receives') || label.includes('transport') || label.includes('watching')) {
        report.stages[label].observed={};
        for(const r of roles) report.stages[label].observed[r.label]={
          acks:r.acks,stats:await stats(r),
          ui:await js(r,()=>({tiles:document.querySelectorAll('.o-video-tile').length,remoteVideos:document.querySelectorAll('.o-video-tile:not([data-source-id^="local-"]) video').length,
            meters:window.__mediaTestMeters.map(m=>({state:m.analyzer.context.state,tracks:m.stream.getAudioTracks().length})),peerStates:window.__mediaTestPeers.map(pc=>({connection:pc.connectionState,ice:pc.iceConnectionState,tx:pc.getSenders().map(s=>s.track?.kind||null),rx:pc.getReceivers().map(s=>s.track?.kind||null)}))
          }))
        };
      }
      save();return false;
    }
    return true;
  }
  try {
    await app.whenReady();
    let a,b,firstCode,reverseCode,identities;
    if(!await check('initialize two renderers',async()=>{
      a=await openRole('A');b=await openRole('B');
      return {electron:process.versions.electron,distinctOrigins:a.web.url!==b.web.url,direct:a.runtime.config.direct&&b.runtime.config.direct};
    }))return;
    await check('empty room text alignment',async()=>{
      await action(a,'Salas');
      const geometry=await js(a,()=>{
        const box=document.querySelector('.v-first-room.v-empty')?.getBoundingClientRect();
        const text=document.querySelector('.v-first-room.v-empty p')?.getBoundingClientRect();
        return box&&text?{offset:Math.abs((box.left+box.right-text.left-text.right)/2),inside:text.left>=box.left&&text.right<=box.right}:null;
      });
      assert.ok(geometry&&geometry.offset<1&&geometry.inside);
      return geometry;
    });
    if(process.env.OLEAF_TEST_LAYOUT_ONLY==='1'){
      await makeRoom(a,'Sala teste A');await share(a);
      await check('focused toolbar stays at stage bottom',()=>checkToolbar(a));
      return;
    }
    if(process.env.OLEAF_TEST_CROP_ONLY==='1'){
      await check('icon crop persists decoded image through native IPC',async()=>{
        await action(a,'Nova sala');await field(a,'.v-room-form input','Crop fixture');
        const original=require('electron').nativeImage.createFromPath(path.join(root,'apps/web/public/oleaf/forest-home.jpg')).resize({width:320,height:180}).toDataURL();
        const cases=[['image/png','image/jpeg'],['image/jpeg','image/png'],['image/webp','image/png'],['image/png','image/png']];
        const results=[];let expectedCrop;
        for(const [actual,declared]of cases){
          await js(a,async(original,actual,declared)=>{
            const image=new Image();image.src=original;await image.decode();
            const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.getContext('2d').drawImage(image,0,0);
            const bytes=Uint8Array.from(atob(canvas.toDataURL(actual).split(',')[1]),char=>char.charCodeAt(0));
            const transfer=new DataTransfer();transfer.items.add(new File([bytes],'fixture.'+(declared==='image/jpeg'?'jpg':'png'),{type:declared}));
            const input=document.querySelector('.of-editor input[type=file]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
          },original,actual,declared);
          await element(a,'.of-crop-dialog');
          await wait(()=>js(a,()=>document.querySelector('.of-crop-viewport img')?.naturalWidth>0),'decoded crop preview');
          await field(a,'.of-crop-zoom input','1.35');
          await js(a,()=>document.querySelector('.of-crop-viewport').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));
          await action(a,'Aplicar');
          const result=await wait(()=>js(a,()=>{
            const alert=document.querySelector('.of-crop-dialog [role=alert]');
            return alert?{error:true,nativeRejected:alert.textContent.includes('Imagem ou enquadramento inválido')}:!document.querySelector('.of-crop-dialog')?{applied:true}:null;
          }),'icon crop apply');
          report.stages[stage].lastApply={actual,declared,...result};save();
          assert.ok(result.applied,JSON.stringify({actual,declared,...result}));
          const crop=await js(a,()=>document.querySelector('.of-edit-image img')?.src);
          assert.ok(crop);const saved=await a.runtime.readImageSource(crop);assert.ok(saved);
          assert.equal(saved.framing.zoom,1.35);assert.ok(saved.framing.x>.5);
          await action(a,'Editar ícone');await action(a,'Ajustar enquadramento');
          await wait(()=>js(a,()=>Number(document.querySelector('.of-crop-zoom input')?.value)===1.35),'restored framing');
          assert.equal(await js(a,()=>document.querySelector('.of-crop-viewport img')?.src),saved.source);
          const beforeTransform=await js(a,()=>document.querySelector('.of-crop-viewport img')?.style.transform);
          await field(a,'.of-crop-zoom input','2.25');
          await js(a,()=>document.querySelector('.of-crop-viewport').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true})));
          await wait(()=>js(a,()=>Number(document.querySelector('.of-crop-zoom input')?.value)===2.25),'edited framing before cancel');
          assert.notEqual(await js(a,()=>document.querySelector('.of-crop-viewport img')?.style.transform),beforeTransform);
          await action(a,'Cancelar');await wait(()=>js(a,()=>!document.querySelector('.of-crop-dialog')),'crop cancelled');
          assert.equal(await js(a,()=>document.querySelector('.of-edit-image img')?.src),crop);
          assert.deepEqual(await a.runtime.readImageSource(crop),saved);expectedCrop=crop;
          results.push({actual,declared,applied:true,framingRestored:true,cancelPreserved:true});
        }
        await action(a,'Criar sala');await element(a,card('Crop fixture'));
        const room=a.runtime.listSavedRooms().find(room=>room.name==='Crop fixture');assert.ok(room?.visual?.image);
        assert.equal(room.visual.image,expectedCrop);
        const cached=await a.runtime.readImageSource(room.visual.image);assert.ok(cached);
        a.window.webContents.session.flushStorageData();disposeWindow(a);await a.runtime.close();
        a.runtime=await startDirectRuntime({profilePath:path.join(dir,'native-A'),host:'127.0.0.1',advertisedHosts:['203.0.113.77']});
        await mount(a);await element(a,'.oleaf-home');await action(a,'Salas');
        await wait(()=>js(a,(selector,id,crop)=>{const button=document.querySelector(selector);if(button?.closest('.of-card')?.dataset.roomId!==id)return false;const img=button.querySelector('.of-room-icon img');return img?.complete&&img.naturalWidth>0&&img.src===crop;},card('Crop fixture'),room.id,expectedCrop),'persisted room icon decoded');
        const restored=a.runtime.listSavedRooms().find(record=>record.id===room.id);assert.ok(restored);assert.equal(restored.name,room.name);assert.equal(restored.visual.image,expectedCrop);
        assert.deepEqual(await a.runtime.readImageSource(room.visual.image),cached);
        return {cases:results,cacheSurvivedRestart:true,roomIdPreserved:true};
      });
      return;
    }
    if(process.env.OLEAF_TEST_ARTWORK_ONLY==='1'){
      await check('owner artwork survives newer cache and native restart',async()=>{
        await action(a,'Nova sala');await field(a,'.v-room-form input','Saved artwork');await action(a,'Criar sala');
        await element(a,card('Saved artwork'));
        const room=a.runtime.listSavedRooms().find(room=>room.name==='Saved artwork');
        assert.ok(room);
        const image=require('electron').nativeImage.createFromPath(path.join(root,'apps/web/public/oleaf/forest-home.jpg')).resize({width:120,height:64}).toDataURL();
        assert.ok(image.length<44000);
        await a.runtime.updateSavedRoom({roomId:room.id,input:{name:room.name,kind:'screen',visual:{image,banner:image,bannerFraming:{x:.5,y:.5,zoom:1}}}});
        a.window.webContents.session.flushStorageData();
        disposeWindow(a);await a.runtime.close();
        a.runtime=await startDirectRuntime({profilePath:path.join(dir,'native-A'),host:'127.0.0.1',advertisedHosts:['203.0.113.77']});
        await mount(a);await element(a,'.oleaf-home');await action(a,'Salas');
        await wait(()=>js(a,()=>{const img=document.querySelector('.of-card img.of-banner');return !!img?.complete&&img.naturalWidth>0&&!document.querySelector('.of-asset-error');}),'decoded saved room banner');
        const snapshot=await a.window.webContents.capturePage();fs.writeFileSync(path.join(path.dirname(reportPath),'saved-artwork-restored.png'),snapshot.toPNG());
        return {decodedBanner:true,assetError:false,roomIdPreserved:a.runtime.listSavedRooms()[0]?.id===room.id};
      });
      return;
    }
    if(!await check('A creates then enters',()=>makeRoom(a,'Sala teste A')))return;
    const forward=await check('A publishes short code',async()=>{firstCode=await copyShort(a,'Sala teste A');return {shortCodeCharacters:firstCode.length};});
    const joined=forward && await check('B looks up and enters',async()=>{await join(b,firstCode);identities=await both(a,b);return {members:identities.length};});
    if(joined) {
      const sent=await check('A sends B receives',async()=>{await share(a);await listen(b);return {...await measure(b),senderPCMAcknowledged:a.acks};});
      if(sent) {
        await check('focused toolbar stays at stage bottom',()=>checkToolbar(a));
        await check('receiver stops and resumes watching',async()=>{
          await context(b,remoteTile);await action(b,'Parar de assistir');await action(b,'Início');
          await js(b,()=>document.querySelector('.home-connected-room')?.click());await element(b,remoteTile);
          await sleep(1500);
          assert.ok(await js(b,s=>document.querySelector(s)?.textContent.includes('Assistir novamente') && !document.querySelector(s+' video'),remoteTile));
          await action(b,'Assistir novamente');return {retainedAcrossNavigation:true,...await measure(b)};
        });
      }
      const reverse=await check('B sends A receives',async()=>{await share(b);await listen(a);return {...await measure(a),senderPCMAcknowledged:b.acks};});
      if(sent && reverse) await check('media transport interruption',async()=>{
        const result=await tryMediaRecovery(b,a);
        return {injection:'close receiving media RTCPeerConnection in B',...result,otherDirection:await measure(a)};
      });
      await check('restore guest renderer and native runtime',async()=>{
        b.window.webContents.session.flushStorageData();
        disposeWindow(b);await b.runtime.close();
        b.runtime=await startDirectRuntime({profilePath:path.join(dir,'native-B'),host:'127.0.0.1',advertisedHosts:['203.0.113.77']});
        await mount(b);await element(b,'.oleaf-home');
        await action(b,'Salas');await action(b,'Abrir Sala teste A');
        if(await js(b,()=>[...document.querySelectorAll('button')].some(btn=>btn.textContent.trim()==='Entrar na sala')))await action(b,'Entrar na sala');
        const returned=await both(a,b);assert.deepEqual(returned,identities);return {roomRestored:true,sameTwoIds:true};
      });
    }
    // Exercise inverse publication independently, even when A's lookup failed.
    if(await check('B creates then enters',()=>makeRoom(b,'Sala teste B'))) {
      if(await check('B publishes short code',async()=>{reverseCode=await copyShort(b,'Sala teste B');return {shortCodeCharacters:reverseCode.length};}))
        await check('A looks up and enters',async()=>{await join(a,reverseCode);return {members:(await both(b,a)).length};});
    }
  } finally {
    const fails=Object.values(report.stages).some(s=>s.status!=='passed');
    report.finished=new Date().toISOString();report.result=fails?'failed or partial':'passed';
    delete report.activity;save();
    for(const role of roles)disposeWindow(role);
    for(const role of roles){await role.web?.close();await role.runtime?.close();}
    clearTimeout(guard);save();app.exit(fails?1:0);
  }
}
