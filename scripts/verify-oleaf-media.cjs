const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs");
const assert = require("node:assert/strict");

const web = path.resolve(__dirname, "../apps/web");
const vite = require.resolve("vite/package.json", { paths: [web] });
const esbuild = require(require.resolve("esbuild", { paths: [path.dirname(vite)] }));
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oleaf-media-test-"));
process.on("exit", () => {
  const target = path.resolve(directory);
  if (path.dirname(target) === path.resolve(os.tmpdir()) && path.basename(target).startsWith("oleaf-media-test-")) {
    try { fs.rmSync(target, {recursive: true, force: true}); }
    catch { console.warn("Perfil sintético temporário:", target); }
  }
});
app.setPath("userData", path.join(directory, "profile"));
app.disableHardwareAcceleration();

const fixture = `
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { CallView } from "./CallView";
import { SourcePicker } from "./SourcePicker";
import "./preview.css";
import "./oleaf.css";
import "./media-final.css";
const makeStream = () => {
  const canvas = document.createElement("canvas");
  canvas.width=320; canvas.height=180;
  const context=canvas.getContext("2d"); context.fillStyle="green"; context.fillRect(0,0,320,180);
  const stream=canvas.captureStream(0); stream.getVideoTracks()[0].requestFrame();
  return stream;
};
const stream=makeStream(), camera=makeStream();
const person={id:"p",name:"Tina",initials:"TI",color:"red"}, me={...person,id:"me",name:"Teste"};
const room={id:"r",name:"Sala teste",people:[me,person],ownerId:"p"};
const shares=[{id:"screen",kind:"screen",stream,sourceName:"Monitor"},{id:"camera",kind:"camera",stream:camera,sourceName:"Câmera"}].map(s=>({...s,peerId:"p",roomId:"r",name:"Tina"}));
const desktop={
 listSources:async()=>[{id:"w",name:"Janela sintética",type:"window",thumbnail:"data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="}],
 listAudioApps:async()=>[{name:"test.exe",label:"Teste",playing:true}]
};
function Fixture(){
 const [motion,setMotion]=useState(true);
 const [joined,setJoined]=useState(false),[stoppedIds,stop]=useState([]),[miniId,mini]=useState(),[opener,open]=useState(null);
 return <div className="v-page o-call-page" style={{height:650}}>
  <button id="motion" onClick={()=>setMotion(value=>!value)}>Movimento</button>
  <button id="picker" onClick={e=>open(e.currentTarget)}>Seletor</button>
  <CallView joined={joined} alreadyJoined onEnter={()=>setJoined(true)} room={room} selfId="me" onRooms={()=>{}} onLeave={()=>{}}
   capture={{stream:null,pending:false,error:"",source:null,route:null}} onShare={()=>{}} onStop={()=>{}} roomBusy={false}
   media={{shares,stoppedIds,viewers:{screen:stoppedIds.includes("screen")?[]:["me"],camera:[]},peers:[],diagnostics:[],error:""}}
   onWatching={(id,watch)=>stop(previous=>watch?previous.filter(p=>p!==id):[...previous,id])}
   miniId={miniId} onMini={item=>mini(item.id)} onReturnMini={()=>mini(undefined)} />
  {opener && <SourcePicker opener={opener} origin={opener.getBoundingClientRect()} motion={motion} desktop={desktop} pending={false} captureError=""
   onStart={async()=>true} onClosing={()=>{}} onClose={()=>open(null)}/>}
 </div>;
}
createRoot(document.querySelector("#root")).render(<Fixture/>);
`;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function run() {
  await esbuild.build({
    stdin: { contents: fixture, loader: "tsx", resolveDir: path.join(web, "src/vila-preview") },
    bundle: true, outfile: path.join(directory, "fixture.js"), jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' }, loader: { ".woff2": "dataurl", ".png":"dataurl", ".jpg":"dataurl" }
  });
  fs.writeFileSync(path.join(directory, "index.html"), '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><div id="root"></div><script src="fixture.js"></script>');
  const window = new BrowserWindow({ show:false,width:1150,height:800,webPreferences:{sandbox:true,backgroundThrottling:false} });
  const js = expression => window.webContents.executeJavaScript(expression, true);
  const wait = async (expression, label) => {
    for(let i=0;i<100;i++) {
      if(await js(expression)) return;
      await sleep(35);
    }
    throw Error(label);
  };
  const click = selector => js("document.querySelector("+JSON.stringify(selector)+").click()");
  const escape = () => js("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))");
  try {
    await window.loadFile(path.join(directory,"index.html"));
    await wait("document.body.textContent.includes('Prévia da sala')", "missing preview");
    assert.equal(await js("document.querySelectorAll('video').length"),0);
    await click(".o-stage-empty button");
    await wait("document.querySelectorAll('.o-video-tile video').length===2","join did not show both sources");
    const tile=".o-video-tile:first-child";
    await click(tile+" [aria-label^='Quem está assistindo']");
    await wait("document.querySelector('.o-source-popup[data-open=true]').textContent.includes('Teste (você)')","missing confirmed viewer");
    await escape();
    await click(tile+" [aria-label='Volume da transmissão']");
    await wait("document.querySelector('.o-source-popup[data-open=true] input')?.max==='200'","missing volume range");
    await escape();
    await click(tile+" [aria-label='Abrir mini player']");
    assert.equal(await js("document.querySelectorAll('video').length"),1);
    await js("document.querySelector('.o-video-tile').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:150,clientY:160}))");
    await js("[...document.querySelectorAll('.o-context-player button')].find(b=>b.textContent==='Parar de assistir').click()");
    await wait("document.body.textContent.includes('Assistir novamente') && !document.body.textContent.includes('Vídeo no mini player')","stop did not reclaim the mini player");
    assert.equal(await js("document.querySelectorAll('video').length"),1);
    await click("[aria-label='Modo foco']");
    await click("[aria-label='Modo grade']");
    assert.equal(await js("document.querySelectorAll('video').length"),1);
    await click(".o-mini-placeholder button");
    await wait("document.querySelectorAll('video').length===2","resume did not restore the stream");
    await click(tile+" [aria-label='Tela cheia']");
    await wait("!!document.fullscreenElement && !!document.querySelector('.o-source-controls [aria-label=\"Sair da tela cheia\"]')","fullscreen state did not synchronize");
    await js("document.exitFullscreen()");
    await wait("!document.fullscreenElement","fullscreen did not exit");
    assert.equal(await js("document.querySelector('.o-player-controls [aria-label=\"Tela cheia\"]')"),null);
    await click("#picker");
    await wait("!!document.querySelector('.o-source-tile')","source inventory did not appear");
    await click(".o-source-tile");
    await wait("!!document.querySelector('.v-switch')","settings missing");
    await sleep(400);
    const initial=await js("document.querySelector('.o-share-viewport').offsetHeight");
    await click(".v-switch");
    await sleep(65);
    const between=await js("document.querySelector('.o-share-viewport').offsetHeight");
    await sleep(480);
    const expanded=await js("document.querySelector('.o-share-viewport').offsetHeight");
    assert.ok(initial<between && between<expanded,"audio height failed to interpolate "+[initial,between,expanded]);
    await js("document.querySelector('[role=combobox]').focus();document.querySelector('[role=combobox]').click()");
    await wait("!!document.querySelector('[role=listbox]:not([inert])')","list did not open");
    await escape();
    await wait("!document.querySelector('[role=listbox]:not([inert])') && !!document.querySelector('.o-share-modal')","first escape closed the wrong layer");
    await click(".v-switch");
    await sleep(480);
    assert.equal(await js("document.querySelector('.o-share-viewport').offsetHeight"), initial);
    await escape();
    await wait("!document.querySelector('.o-share-modal') && document.activeElement.id==='picker'","modal focus did not return");
    await click("#motion");
    await click("#picker");
    await wait("!!document.querySelector('.o-source-tile')","motion off inventory");
    await click(".o-source-tile");
    await wait("document.querySelector('.o-share-viewport')?.dataset.motion==='false'", "motion preference missing");
    assert.equal(await js("getComputedStyle(document.querySelector('.o-share-viewport')).transitionDuration"), "0s");
    await escape();
    await wait("!document.querySelector('.o-share-modal')", "motion off dismissal");
    console.log("Passed preview, grid, viewers, audio, stop/resume, mini transfer, fullscreen, modal height and nested Escape.");
  } finally {
    window.destroy();
  }
}

app.whenReady().then(run).then(()=>app.exit(0),error=>{console.error(error);app.exit(1);});
