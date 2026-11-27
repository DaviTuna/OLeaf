'use strict';
// Finite synthetic WAN check. Run with Electron on two separate computers.
// Never uses an installed user profile or captures screen/audio.
const {app,BrowserWindow,ipcMain}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {once}=require('node:events');
const assert=require('node:assert/strict');
const {WebSocket}=require('ws');
const {startDirectRuntime}=require('../pilot/direct-runtime.cjs');
const root=path.resolve(__dirname,'..');
const mode=process.env.OLEAF_WAN_MODE??'guest',nonce=process.env.OLEAF_WAN_NONCE;
if(!['host','guest'].includes(mode)||!nonce||!/^[a-f0-9]{32}$/.test(nonce))throw Error('Synthetic probe mode/nonce required.');
const reportPath=process.env.OLEAF_WAN_OUTPUT&&path.resolve(process.env.OLEAF_WAN_OUTPUT);
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-wan-probe-'));
app.setPath('userData',path.join(profile,'electron'));
let runtime,window,web,owner,visitor,finished=false,code=process.env.OLEAF_WAN_CODE;
const report={mode,phase:'starting',startedAt:new Date().toISOString()};
function record(fields){Object.assign(report,fields);if(reportPath){fs.mkdirSync(path.dirname(reportPath),{recursive:true});fs.writeFileSync(reportPath,JSON.stringify(report,null,2));}console.log(JSON.stringify(fields));}
async function cleanup(exitCode){
  if(finished)return;finished=true;clearTimeout(deadline);
  owner?.socket.terminate();visitor?.socket.terminate();if(window&&!window.isDestroyed())window.destroy();
  await runtime?.close();if(web?.listening)await new Promise(resolve=>web.close(resolve));
  // Chromium may hold its task-owned profile until process exit on Windows.
  // The invoking wrapper can remove this exact directory after Electron exits.
  try{fs.rmSync(profile,{recursive:true,force:true});}catch{record({cleanupPending:profile});}
  app.exit(exitCode);
}
const deadline=setTimeout(()=>{record({phase:'failed',error:'Synthetic WAN probe timed out'});void cleanup(1);},9*60*1000);
function request(socket){let serial=0;return(op,data={})=>new Promise((resolve,reject)=>{
  const id=String(++serial),timer=setTimeout(()=>finish(Error('Synthetic protocol timeout')),25000);
  function finish(error,value){clearTimeout(timer);socket.off('message',receive);socket.off('close',closed);error?reject(error):resolve(value);}
  function receive(raw){const m=JSON.parse(raw);if(m.id===id)finish(m.ok?undefined:Error(m.error?.message),m.result);}
  function closed(){finish(Error('Synthetic socket closed'));}socket.on('message',receive);socket.once('close',closed);socket.send(JSON.stringify({id,op,data}));
});}
async function hello(config,name,resumeToken){const socket=new WebSocket(config.signalUrl);socket.on('error',()=>{});await once(socket,'open');const call=request(socket);const welcome=await call('hello',{key:config.accessKey,name,resumeToken,handover:!!resumeToken,rejoin:true});return {socket,request:call,welcome};}
function checkStats(stats){assert.ok(Array.isArray(stats)&&stats.length,'No active data-channel candidate pair');for(const pair of stats){assert.ok(pair.local&&pair.remote,'Missing candidate type');assert.notEqual(pair.local,'relay');assert.notEqual(pair.remote,'relay');}return stats;}
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
  runtime=await startDirectRuntime({profilePath:path.join(profile,'native'),host:'127.0.0.1',advertisedHosts:['203.0.113.77']});
  if(mode==='host'){
    owner=await hello(runtime.config,'WAN owner '+nonce.slice(0,8));const room=await owner.request('create',{name:'Synthetic WAN '+nonce.slice(0,8),kind:'screen'});code=room.code;report.roomId=room.id;
    let verifying=false;
    owner.socket.on('message',raw=>{
      const frame=JSON.parse(raw);if(frame.event!=='snapshot'||verifying)return;
      const room=frame.data?.rooms?.find(r=>r.id===report.roomId);
      if(!room?.members?.some(m=>m.name==='WAN verified '+nonce.slice(0,8)))return;
      verifying=true;
      void(async()=>{const stats=checkStats(await window.webContents.executeJavaScript('window.probeStats()'));record({phase:'passed',nativeTLS:true,directCandidatePairs:stats,finishedAt:new Date().toISOString()});setTimeout(()=>void cleanup(0),3000);})().catch(error=>{record({phase:'failed',error:error.message});void cleanup(1);});
    });
  }else assert.match(code??'',/^[A-HJ-NP-Z2-9]{8}$/);
  const preload=path.join(profile,'preload.cjs');
  fs.writeFileSync(preload,`const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('probe',{call:(method,payload)=>ipcRenderer.invoke('probe:direct',method,payload),event:data=>ipcRenderer.invoke('probe:event',data),settings:${JSON.stringify({mode,code,roomId:report.roomId})}});`);
  const vite=require.resolve('vite/package.json',{paths:[path.join(root,'apps/web')]});
  const built=await require(require.resolve('esbuild',{paths:[path.dirname(vite)]})).build({stdin:{contents:`import {InternetGateway} from './apps/web/src/vila-preview/internet-gateway';
    import {Peer} from './apps/web/node_modules/peerjs/dist/bundler.mjs';
    const bridge={internetInfo:()=>window.probe.call('internetInfo'),connectInternet:p=>window.probe.call('connectInternet',p),resumeLocalRoom:id=>window.probe.call('resumeLocalRoom',id)};
    const traces=[];const trace=(type,extra={})=>{traces.push({type,...extra});if(traces.length>64)traces.shift();};
    const watch=(dc,direction)=>{trace('data-connection',{direction,kind:dc.metadata?.kind});dc.on('error',e=>trace('data-error',{error:e.type??e.message}));dc.on('open',()=>trace('data-open'));dc.on('close',()=>trace('data-close'));
      queueMicrotask(()=>{const pc=dc.peerConnection;if(!pc){trace('no-peer-connection');return;}const state=()=>{trace('ice-state',{state:pc.iceConnectionState,connection:pc.connectionState,gathering:pc.iceGatheringState,remoteTypes:[...(pc.remoteDescription?.sdp??'').matchAll(/ typ (host|srflx|prflx|relay)/g)].map(x=>x[1])});};
      pc.addEventListener('iceconnectionstatechange',state);pc.addEventListener('connectionstatechange',state);pc.addEventListener('icegatheringstatechange',state);pc.addEventListener('icecandidate',e=>{if(e.candidate)trace('local-candidate',{kind:e.candidate.type});});state();});return dc;};
    const gateway=new InternetGateway(bridge,{createPeer:(id,options)=>{const peer=new Peer(id,options),connect=peer.connect.bind(peer);peer.connect=(...args)=>watch(connect(...args),'out');peer.on('connection',dc=>watch(dc,'in'));peer.on('error',e=>trace('peer-error',{error:e.type}));return peer;}});window.probeGateway=gateway;
    window.probeStats=async()=>{const rows=[];for(const s of gateway.streams.values()){const pc=s.connection.peerConnection;if(!pc)continue;const stats=await pc.getStats();let pair;stats.forEach(r=>{if(r.type==='transport'&&r.selectedCandidatePairId)pair=stats.get(r.selectedCandidatePairId)});if(!pair)stats.forEach(r=>{if(r.type==='candidate-pair'&&r.state==='succeeded'&&r.nominated)pair=r});if(pair)rows.push({local:stats.get(pair.localCandidateId)?.candidateType,remote:stats.get(pair.remoteCandidateId)?.candidateType});}return rows;};
    (async()=>{await gateway.ensureOnline();const {mode,code,roomId}=window.probe.settings;
      if(mode==='host'){await gateway.publishRoom(roomId,code);await window.probe.event({phase:'ready'});}
      else{const route=await gateway.connectInvite(code);await window.probe.event({phase:'joined',route});await window.probe.event({phase:'passed',stats:await window.probeStats()});}
    })().catch(e=>window.probe.event({phase:'failed',error:e.message,networkTrace:traces}));`,resolveDir:root,loader:'ts'},bundle:true,platform:'browser',write:false,format:'iife',logLevel:'silent'});
  const js=built.outputFiles[0].contents;
  web=http.createServer((req,res)=>{if(req.url==='/probe.js')res.writeHead(200,{'Content-Type':'text/javascript'}).end(js);else res.writeHead(200,{'Content-Type':'text/html','Content-Security-Policy':"default-src 'self';script-src 'self';connect-src 'self' ws://127.0.0.1:* https://0.peerjs.com wss://0.peerjs.com"}).end('<!doctype html><script src="/probe.js"></script>');});
  web.listen(0,'127.0.0.1');await once(web,'listening');
  window=new BrowserWindow({show:false,width:640,height:480,webPreferences:{preload,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
  function authorized(event){if(event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame)throw Error('Untrusted probe caller');}
  ipcMain.handle('probe:direct',(event,method,payload)=>{authorized(event);if(!['internetInfo','connectInternet','resumeLocalRoom'].includes(method))throw Error('Invalid method');return runtime[method](payload);});
  ipcMain.handle('probe:event',async(event,data)=>{
    authorized(event);
    if(data.phase==='failed'){record({phase:'failed',error:String(data.error).slice(0,500),networkTrace:data.networkTrace});void cleanup(1);return;}
    if(data.phase==='ready'){record({phase:'ready',code});return;}
    if(data.phase==='joined'){
      visitor=await hello(data.route.config,'WAN guest '+nonce.slice(0,8),data.route.resumeProof);
      const joined=await visitor.request('join',{code});assert.equal(joined.id,data.route.roomId);await visitor.request('ping');
      const firstIdentity=visitor.welcome.identity.id;
      const saved=await runtime.connectInternet({code,roomId:joined.id});assert.ok(saved.resumeProof,'Missing durable return proof');
      const previous=visitor;visitor=await hello(saved.config,'WAN returning '+nonce.slice(0,8),saved.resumeProof);previous.socket.terminate();
      assert.equal(visitor.welcome.identity.id,firstIdentity);assert.equal((await visitor.request('join',{code})).id,joined.id);await visitor.request('ping');
      await visitor.request('name',{name:'WAN verified '+nonce.slice(0,8)});
      record({phase:'joined',nativeTLS:true,durableReturn:true,roomId:joined.id});return;
    }
    if(data.phase==='passed'){const stats=checkStats(data.stats);record({phase:'passed',nativeTLS:true,directCandidatePairs:stats,finishedAt:new Date().toISOString()});setTimeout(()=>void cleanup(0),1500);}
  });
  await window.loadURL('http://127.0.0.1:'+web.address().port+'/');
}).catch(error=>{record({phase:'failed',error:error.message});void cleanup(1);});
