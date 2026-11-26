// Real PeerSessions, real loopback WebRTC, synthetic 640x360 frames, no devices.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
if (!process.versions.electron) {
  const desktop = path.resolve(__dirname, "../apps/desktop");
  const electron = require(require.resolve("electron", {paths:[desktop]}));
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "oleaf-033-transport-"));
  try {
    const {spawnSync} = require("node:child_process");
    const env = {...process.env};
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawnSync(electron,[__filename,temp],{env,stdio:"inherit",windowsHide:true,timeout:110_000});
    if (child.error) throw child.error;
    process.exitCode=child.status ?? 1;
  } finally {
    fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:200});
  }
  return;
}
const { app, BrowserWindow } = require("electron");
const web = path.resolve(__dirname, "../apps/web");
const viteDirectory = path.dirname(require.resolve("vite/package.json", { paths: [web] }));
const esbuild = require(require.resolve("esbuild", { paths: [viteDirectory] }));
const temp = process.argv[2];
app.setPath("userData", path.join(temp, "profile"));
const fixture = `
  import { PeerSession } from "./peer-session";
  const clients = new Map(), members = [], sessions = new Map();
  const room = { id:"room", members };
  const notify = () => clients.forEach(c => c.changed?.());
  window.join = id => {
    const member = {id, connectionId:id, name:id};
    members.push(member);
    const c = {
      identity:member, getSnapshot:() => ({rooms:[room], status:"connected", joinedRoomIds:["room"], iceServers:[]}),
      subscribe:cb => {c.changed=cb; return () => {delete c.changed}},
      onSignal:cb => {c.signal=cb; return () => {delete c.signal}},
      request:async (event,data) => {
        if (event === "signal") {
          clients.get(data.target)?.signal?.({...data, from:id, connectionId:id});
        }
        if (event === "sharing" && data.kind === "screen") {
          Object.assign(member,{sharing:data.sharing, sourceName:data.sourceName, streamId:data.streamId});
          notify();
        }
      }
    };
    clients.set(id,c);
    sessions.set(id,new PeerSession(c));
    sessions.get(id).start();
    notify();
  };
  let frame=0;
  const captures=new Map(), painters=new Map();
  window.publishCanvas = async (publisher="a") => {
    captures.get(publisher)?.getTracks().forEach(t => t.stop());
    const canvas=document.createElement("canvas");
    canvas.width=640; canvas.height=360;
    const ctx=canvas.getContext("2d");
    const capture=canvas.captureStream(0);
    captures.set(publisher,capture);
    const track=capture.getVideoTracks()[0];
    const paint=() => {
      ctx.fillStyle="#164"; ctx.fillRect(0,0,640,360);
      ctx.fillStyle="#f82"; ctx.fillRect((++frame*7)%580,60,60,60);
      track.requestFrame();
    };
    paint();
    painters.set(publisher,paint);
    await sessions.get(publisher).setLocalStream(capture,"Canvas","room");
    return track.id;
  };
  window.draw = () => painters.forEach(paint=>paint());
  window.watch = active => sessions.get("b").setWatching("room:a:screen",active);
  window.recover = () => sessions.get("b").retry("room","a");
  window.restartPublisherLink = () => sessions.get("a").retry("room","b");
  const generations = new WeakMap();
  let generation = 0;
  const generationOf = pc => {
    if (!pc) return 0;
    if (!generations.has(pc)) generations.set(pc, ++generation);
    return generations.get(pc);
  };
  window.measure = async () => {
    const result={};
    for (const id of ["b","c"]) {
      const session=sessions.get(id);
      if (!session) continue;
      // Read native sender parameters and RTP counters without changing negotiation.
      const pc=sessions.get("a").contexts.get("room")?.transport.peers.get(id)?.pc;
      const rx=session.contexts.get("room")?.transport.peers.get("a")?.pc;
      const sender=pc?.getSenders().find(s => s.track?.kind==="video");
      const txStats=await pc?.getStats(), rxStats=await rx?.getStats();
      const select=(stats,type) => [...(stats?.values()??[])].find(s => s.type===type && s.kind==="video");
      const out=select(txStats,"outbound-rtp"), input=select(rxStats,"inbound-rtp");
      const share=session.getSnapshot().shares.find(s=>s.peerId==="a" && s.kind==="screen");
      const actual=share?.stream;
      let video=document.getElementById(id+"-video");
      if (!video) { video=document.createElement("video"); video.id=id+"-video"; video.autoplay=true; video.muted=true; document.body.appendChild(video); }
      if (video.srcObject !== (actual ?? null)) {
        video.srcObject=actual ?? null;
        if (actual) video.play().catch(()=>{});
      }
      const quality=video.getVideoPlaybackQuality();
      result[id]={ trackId:sender?.track?.id, active:sender?.getParameters().encodings[0]?.active, frames:out?.framesEncoded,
        bytes:out?.bytesSent, decoded:input?.framesDecoded, codec:txStats?.get(out?.codecId)?.mimeType,
        source:share?.stream.id, state:pc?.connectionState, receiver:rx?.connectionState,
        presented:quality.totalVideoFrames-quality.droppedVideoFrames, bound:!!actual && video.srcObject===actual,
        senderGeneration:generationOf(pc), receiverGeneration:generationOf(rx),
        errors:session.getSnapshot().error, publisherError:sessions.get("a").getSnapshot().error,
      };
    }
    result.fromB={};
    for (const id of ["a","c"]) {
      const pc=sessions.get(id)?.contexts.get("room")?.transport.peers.get("b")?.pc;
      const stats=await pc?.getStats();
      const entry=[...(stats?.values()??[])].find(s=>s.type==="inbound-rtp" && s.kind==="video");
      if (entry) result.fromB[id]={decoded:entry.framesDecoded,codec:stats.get(entry.codecId)?.mimeType};
    }
    return result;
  };
  window.finish = () => {
    sessions.forEach(s=>s.close());
    captures.forEach(c=>c.getTracks().forEach(t=>t.stop()));
  };
`;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function run() {
  await esbuild.build({stdin:{contents:fixture,resolveDir:path.join(web,"src/vila-preview"),loader:"ts"},
    bundle:true,outfile:path.join(temp,"fixture.js")});
  fs.writeFileSync(path.join(temp,"index.html"), '<script src="fixture.js"></script>');
  const win = new BrowserWindow({show:false,webPreferences:{sandbox:true}});
  const js = code => win.webContents.executeJavaScript(code);
  let timer, drawing=false;
  const reported = {};
  async function wait(label, predicate) {
    let current;
    for (let i=0;i<60;i++) {
      await sleep(200);
      current=await js("measure()");
      if (predicate(current)) return current;
    }
    throw Error(label+" timed out "+JSON.stringify(current));
  }
  try {
    await win.loadFile(path.join(temp,"index.html"));
    await js('join("a"); join("b"); publishCanvas()');
    timer=setInterval(()=>{
      if (drawing) return;
      drawing=true;
      js("draw()").catch(()=>{}).finally(()=>{drawing=false});
    },50);
    await wait("initial subscriber",s=>s.b?.decoded>=3);
    await js('publishCanvas("b")');
    await wait("duplex video",s=>s.fromB.a?.decoded>=3);
    await js('join("c")');
    const joined=await wait("late join",s=>s.c?.decoded>=3 && s.b?.decoded>=3 && s.fromB.c?.decoded>=3);
    for (const p of [joined.b,joined.c]) assert.equal(p.codec,"video/H264");
    reported.negotiated=[joined.b.codec,joined.c.codec];
    reported.duplex=joined.fromB;
    assert(Object.values(joined.fromB).every(s=>s.codec==="video/H264"));
    await js("watch(false)");
    await wait("scoped pause",s=>s.b.active===false && s.c.active===true && s.b.source);
    await sleep(600); // drain in-flight frames and retransmissions
    const before=await js("measure()");
    await sleep(1600);
    const after=await js("measure()");
    const delta=(a,b,key)=>b[key]-a[key];
    reported.pausedWindow=Object.fromEntries(["b","c"].map(id=>[id,{
      active:after[id].active, frames:delta(before[id],after[id],"frames"),
      bytes:delta(before[id],after[id],"bytes"), decoded:delta(before[id],after[id],"decoded")
    }]));
    assert.equal(reported.pausedWindow.b.frames,0);
    assert.equal(reported.pausedWindow.b.bytes,0);
    assert(reported.pausedWindow.c.frames>0 && reported.pausedWindow.c.decoded>0);
    await js("watch(true)");
    const resumed=await wait("resume",s=>s.b.active && s.b.decoded>after.b.decoded+2);
    reported.resumedFrames=delta(after.b,resumed.b,"decoded");
    await js("watch(false)");
    await wait("second pause",s=>s.b.active===false);
    const nextTrack=await js("publishCanvas()");
    const replacement=joined.b.source;
    assert.notEqual(nextTrack,joined.b.trackId);
    await wait("replacement remains scoped",s=>s.b.active===false && s.b.source===replacement &&
      s.c.active && s.c.source===replacement && s.b.trackId===nextTrack && s.c.trackId===nextTrack);
    await js("watch(true)");
    const replacing=await js("measure()");
    await wait("replacement resumes",s=>s.b.active && s.b.decoded>replacing.b.decoded+2);
    reported.replacement=true;
    for (const method of ["recover","restartPublisherLink"]) {
      const initial=await js("measure()");
      await js(method+"()");
      const generationKey=method==="recover"?"receiverGeneration":"senderGeneration";
      const fresh=await wait(method,s=>s.b[generationKey]!==initial.b[generationKey] && s.b.active &&
        s.b.bound && s.b.presented>0 && s.b.decoded>2 && s.b.source===replacement);
      const progressed=await wait(method+" progress",s=>s.b.presented>fresh.b.presented+2 &&
        s.b[generationKey]===fresh.b[generationKey] && s.b.bound && s.b.source===replacement &&
        s.b.decoded>fresh.b.decoded+2 && s.c.decoded>initial.c.decoded &&
        s.c.senderGeneration===initial.c.senderGeneration && s.c.receiverGeneration===initial.c.receiverGeneration);
      reported[method]={presented:progressed.b.presented-fresh.b.presented,healthyDecoded:progressed.c.decoded-initial.c.decoded,
        generationChanged:true, healthyGenerationPreserved:true, bound:progressed.b.bound};
    }
    console.log(JSON.stringify(reported));
  } finally {
    clearInterval(timer);
    await js("finish()").catch(()=>{});
    win.destroy();
  }
}
const watchdog=setTimeout(()=>{console.error("Transport fixture exceeded 100 seconds");app.exit(1)},100_000);
app.whenReady().then(run).then(()=>app.exit(0),e=>{console.error(e);app.exit(1)}).finally(()=>clearTimeout(watchdog));
