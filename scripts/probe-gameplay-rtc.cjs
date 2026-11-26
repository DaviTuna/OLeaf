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
  const fixture = `
    import { PeerSession } from "./peer-session";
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
      canvas.width=1280; canvas.height=720;
      const ctx=canvas.getContext("2d");
      let frame=0;
      const stream=canvas.captureStream(0);
      const track=stream.getVideoTracks()[0];
      function draw() {
        ctx.fillStyle="#134";ctx.fillRect(0,0,1280,720);ctx.fillStyle="#fc8";
        for(let i=0;i<64;i++) ctx.fillRect((i*97+frame*8)%1280,(i*53)%720,32,48);
        track.requestFrame(); window.sourceFrames=++frame;
      }
      draw(); window.drawFrame=draw;
      await clients.get("a").session.setLocalStream(stream, "Synthetic", "room");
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
    },1000/30);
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
    for(const visibility of ["visible","hidden"]) {
      if(visibility==="hidden") win.hide();
      await sleep(900);
      app.getAppMetrics();
      const sourceBefore=await js('sourceFrames');
      const before=await js('sample()');
      await sleep(3200);
      const after=await js('sample()');
      const renderer=app.getAppMetrics().find(m=>m.pid===win.webContents.getOSProcessId());
      const decoded=id=>after[id].find(s=>s.direction==="inbound"&&s.peer==="a")?.frames -
        before[id].find(s=>s.direction==="inbound"&&s.peer==="a")?.frames;
      console.log(JSON.stringify({visibility, documentVisibility:await js('document.visibilityState'),
        sourceFrames:await js('sourceFrames')-sourceBefore,
        combinedRendererCpuPercent:renderer?.cpu.percentCPUUsage, decodedB:decoded("b"), decodedC:decoded("c"),sender:after.a}));
      if(visibility==="visible") assert(decoded("b")>0 && decoded("c")>0);
    }
  } finally { clearInterval(timer);win.destroy(); }
}
app.whenReady().then(run).then(()=>app.exit(0), error=>{ console.error(error);app.exit(1); });
process.on("exit",()=>{try {fs.rmSync(temp,{recursive:true,force:true});} catch {console.warn("Temporary probe profile",temp);}});
