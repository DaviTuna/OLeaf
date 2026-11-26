// Measures frame timestamps only; frame pixels are closed immediately, never saved.
const {app,BrowserWindow,desktopCapturer,session,screen}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-high-fps-'));
app.setPath('userData',path.join(temp,'profile'));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
 let source,consumer;
 try{
  const title='OLeaf FPS isolated '+Date.now();
  fs.writeFileSync(path.join(temp,'source.html'),`<title>${title}</title><style>body{margin:0;background:#13242a;color:white;font:18px system-ui;overflow:hidden}.bar{position:absolute;width:100px;height:100%;background:#f0525a;animation:move .6s linear infinite alternate}@keyframes move{to{transform:translateX(850px)}}</style><div class=bar></div><p style="position:relative">OLeaf — teste de captura 120 FPS (fecha automaticamente)</p><script>window.ticks=0;function tick(){ticks++;requestAnimationFrame(tick)}requestAnimationFrame(tick)</script>`);
  fs.writeFileSync(path.join(temp,'consumer.html'),`<video autoplay muted playsinline style="width:160px;height:90px"></video><script>
  window.run=async (fps,transition=false)=>{
   const stream=await navigator.mediaDevices.getDisplayMedia({video:{width:{ideal:1920,max:1920},height:{ideal:1080,max:1080},frameRate:{ideal:transition?60:fps,max:transition?60:fps}},audio:false});
   if(transition)await stream.getVideoTracks()[0].applyConstraints({width:{ideal:1920,max:1920},height:{ideal:1080,max:1080},frameRate:{ideal:fps,max:fps}});
   const track=stream.getVideoTracks()[0],video=document.querySelector('video');video.srcObject=stream;await video.play();
   let frames=0,reading=true;const clone=track.clone();const processor=new MediaStreamTrackProcessor({track:clone}),reader=processor.readable.getReader();
   const loop=(async()=>{while(reading){const {value,done}=await reader.read();if(done)break;frames++;value.close();}})();
   await new Promise(r=>setTimeout(r,600));let initial=frames,start=performance.now(),quality=video.getVideoPlaybackQuality();
   await new Promise(r=>setTimeout(r,3000));const elapsed=performance.now()-start,q=video.getVideoPlaybackQuality();
   const result={requested:fps,settings:track.getSettings(),capabilities:track.getCapabilities(),capturedFps:(frames-initial)*1000/elapsed,displayedFps:(q.totalVideoFrames-q.droppedVideoFrames-quality.totalVideoFrames+quality.droppedVideoFrames)*1000/elapsed,dropped:q.droppedVideoFrames-quality.droppedVideoFrames};
   reading=false;await reader.cancel();await loop;clone.stop();track.stop();video.srcObject=null;return result;
  };</script>`);
  source=new BrowserWindow({width:960,height:540,show:false,frame:false,skipTaskbar:true,title,webPreferences:{sandbox:true,backgroundThrottling:false}});
  consumer=new BrowserWindow({width:320,height:200,show:false,webPreferences:{sandbox:true,backgroundThrottling:false}});
  await source.loadFile(path.join(temp,'source.html'));source.showInactive();
  session.defaultSession.setPermissionRequestHandler((wc,permission,cb)=>cb(wc===consumer.webContents&&['media','display-capture'].includes(permission)));
  const monitor=process.env.OLEAF_FPS_SURFACE==='monitor';
  session.defaultSession.setDisplayMediaRequestHandler(async(req,cb)=>{
   if(req.frame!==consumer.webContents.mainFrame){cb({});return;}
   const sources=await desktopCapturer.getSources({types:[monitor?'screen':'window'],thumbnailSize:{width:0,height:0}});
   const owned=monitor?sources.find(s=>s.display_id===String(screen.getDisplayMatching(source.getBounds()).id)):sources.find(s=>s.id===source.getMediaSourceId());cb(owned?{video:owned}:{});
  });
  await consumer.loadFile(path.join(temp,'consumer.html'));
  const samples=[];
  const transition=process.env.OLEAF_FPS_TRANSITION==='1';
  for(const fps of transition?[120]:[60,120]){const tick=await source.webContents.executeJavaScript('ticks'),time=performance.now();
   const sample=await consumer.webContents.executeJavaScript(`run(${fps},${transition})`);sample.transition=transition;sample.sourceAnimationFps=((await source.webContents.executeJavaScript('ticks'))-tick)*1000/(performance.now()-time);samples.push(sample);
  }
  const result={versions:process.versions,display:screen.getDisplayMatching(source.getBounds()),surface:monitor?'monitor':'owned-window',pixelDataSaved:false,samples};
  const out=path.resolve(__dirname,'../../../outputs/oleaf-fps-mini-040');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,process.env.OLEAF_FPS_RESULT||'capture-window.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify({chrome:process.versions.chrome,electron:process.versions.electron,samples:samples.map(({requested,capturedFps,displayedFps,sourceAnimationFps,settings,dropped})=>({requested,capturedFps,displayedFps,sourceAnimationFps,settings,dropped}))}));
 }finally{source?.destroy();consumer?.destroy();}
}).then(()=>app.exit(0),e=>{console.error(e);app.exit(1);});
process.on('exit',()=>console.log('Task-owned high FPS profile:',temp));
