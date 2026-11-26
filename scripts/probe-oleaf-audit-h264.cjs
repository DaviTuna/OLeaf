// Run with the workspace Electron binary. All three clients and signaling are local.
const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const assert = require("node:assert/strict");
const web = path.resolve(__dirname, "../apps/web");
const vite = require.resolve("vite/package.json", { paths: [web] });
const esbuild = require(require.resolve("esbuild", { paths: [path.dirname(vite)] }));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "oleaf-rtc-probe-"));
app.setPath("userData", path.join(temp, "profile"));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function run() {
  const results=[];
  const fixture = `
    import { PeerSession } from "./peer-session";
    // Diagnostic experiment only; no change to application codec policy.
    const addTrack=RTCPeerConnection.prototype.addTrack;
    RTCPeerConnection.prototype.addTrack=function(track,...streams){
      const sender=addTrack.call(this,track,...streams);
      if(track.kind==='video'){
        const capabilities=RTCRtpReceiver.getCapabilities('video')?.codecs ?? [];
        const h264=capabilities.filter(c=>c.mimeType.toLowerCase()==='video/h264');
        if(h264.length)this.getTransceivers().find(t=>t.sender===sender)?.setCodecPreferences([...h264,...capabilities.filter(c=>c.mimeType.toLowerCase()!=='video/h264')]);
      }
      return sender;
    };
    const clients = new Map(), members = [];
    const room = { id: "room", name: "Probe", members };
    const notify = () => clients.forEach(c => c.changed?.());
    window.join = id => {
      const member = { id, connectionId: id, name: id };
      members.push(member);
      const client = {
        identity: member, getSnapshot: () => ({ rooms:[room], status:"connected", joinedRoomIds:["room"], iceServers:[] }),
        subscribe: cb => { client.changed=cb; return () => {}; },
        onSignal: cb => { client.signal=cb; return () => {}; },
        request: async (event, data) => {
          if (event === "signal") clients.get(data.target)?.signal({ ...data, from:id, connectionId:id });
          if (event === "sharing") {
            Object.assign(member, {sharing:data.sharing, sourceName:data.sourceName, streamId:data.streamId});
            notify();
          }
        },
      };
      clients.set(id, client);
      client.session = new PeerSession(client);
      client.session.start();
      notify();
    };
    window.startSynthetic = async () => {
      const canvas = document.createElement("canvas");
      canvas.width=1920; canvas.height=1080;
      const ctx=canvas.getContext("2d");
      let frame=0;
      const stream=canvas.captureStream(0);
      const track=stream.getVideoTracks()[0];
      function draw() {
        ctx.fillStyle="#134";ctx.fillRect(0,0,1920,1080);ctx.fillStyle="#fc8";
        for(let i=0;i<64;i++) ctx.fillRect((i*97+frame*8)%1920,(i*53)%1080,32,48);
        track.requestFrame(); window.sourceFrames=++frame;
      }
      draw(); window.drawFrame=draw;
      await clients.get("a").session.setLocalStream(stream, "Synthetic", "room", {resolution:1080,fps:60,bitrate:12,mode:"custom",priority:"balanced"});
    };
    window.sample = async () => {
      const out={};
      for (const [id,c] of clients) {
        const diagnostics=await c.session.diagnose();
        out[id]=diagnostics.flatMap(p=>(p.videoStreams||[]).map(s=>({peer:p.peerId, ...s})));
        for(const share of c.session.getSnapshot().shares) {
          if(share.peerId!=="a" || document.getElementById(id)) continue;
          const player=document.createElement("video");player.id=id;player.srcObject=share.stream;
          player.muted=true;player.autoplay=true;player.width=160;document.body.appendChild(player);
        }
      }
      return out;
    };
  `;
  await esbuild.build({ stdin:{contents:fixture,resolveDir:path.join(web,"src/vila-preview"),loader:"ts"},
    bundle:true,outfile:path.join(temp,"fixture.js") });
  fs.writeFileSync(path.join(temp,"index.html"), '<script src="fixture.js"></script>');
  const win = new BrowserWindow({ title:"OLeaf · synthetic RTC probe", width:640,height:360,show:false,webPreferences:{sandbox:true} });
  const js = code => win.webContents.executeJavaScript(code);
  let timer;
  try {
    await win.loadFile(path.join(temp,"index.html"));
    win.show();
    win.focus();
    await js('join("a"); join("b"); startSynthetic()');
    let drawing=false;
    timer=setInterval(()=>{
      if(drawing)return;
      drawing=true;
      js('drawFrame()').catch(()=>{}).finally(()=>{drawing=false;});
    },1000/60);
    const receives = (stats,id) => stats[id]?.some(s=>s.peer==="a" && s.direction==="inbound" && s.frames>0);
    async function waitForVideo(id) {
      for(let i=0;i<24;i++) {
        await sleep(300);
        const stats=await js('sample()');
        if(receives(stats,id)) return stats;
      }
      throw Error("No decoded frames for "+id);
    }
    await waitForVideo("b");
    await js('join("c")');
    const joined=await waitForVideo("c");
    assert(receives(joined,"b"));
    // Repeat visible after hidden: startup bandwidth adaptation must not be
    // confused with a causal effect of hiding the window.
    for(const visibility of ["visible","hidden","visible-return"]) {
      if(visibility==="hidden") win.hide();
      else {win.show();win.focus();}
      await sleep(7000);
      app.getAppMetrics();
      const sourceBefore=await js('sourceFrames');
      const before=await js('sample()');
      await sleep(5000);
      const after=await js('sample()');
      const renderer=app.getAppMetrics().find(m=>m.pid===win.webContents.getOSProcessId());
      const decoded=id=>after[id].find(s=>s.direction==="inbound"&&s.peer==="a")?.frames -
        before[id].find(s=>s.direction==="inbound"&&s.peer==="a")?.frames;
      const result={visibility, documentVisibility:await js('document.visibilityState'),
        sourceFrames:await js('sourceFrames')-sourceBefore,
        combinedRendererCpuPercent:renderer?.cpu.percentCPUUsage, decodedB:decoded("b"), decodedC:decoded("c"),sender:after.a};results.push(result);console.log(JSON.stringify(result));
      if(visibility==="visible") assert(decoded("b")>0 && decoded("c")>0);
    }
    const output=path.resolve(__dirname,"../../../outputs/oleaf-auditoria");
    fs.mkdirSync(output,{recursive:true});
    fs.writeFileSync(path.join(output,"probe-h264-1080p60.json"),JSON.stringify({requested:{resolution:1080,fps:60,bitrateMbps:12,receivers:2},results,gpuFeatureStatus:app.getGPUFeatureStatus(),limitation:"Synthetic canvas, three clients in one renderer, local signaling/network; not physical screen capture or a game on the friend computer."},null,2));
  } finally { clearInterval(timer);win.destroy(); }
}
app.whenReady().then(run).then(()=>app.exit(0), error=>{ console.error(error);app.exit(1); });
process.on("exit",()=>{try {fs.rmSync(temp,{recursive:true,force:true});} catch {console.warn("Temporary probe profile",temp);}});
