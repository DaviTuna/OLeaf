const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs");
const assert = require("node:assert/strict");

const web = path.resolve(__dirname, "../apps/web");
const vite = require.resolve("vite/package.json", { paths: [web] });
const esbuild = require(require.resolve("esbuild", { paths: [path.dirname(vite)] }));
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "oleaf-gameplay-ui-"));
process.on("exit", () => {
  const target = path.resolve(directory);
  if (path.dirname(target) === path.resolve(os.tmpdir()) && path.basename(target).startsWith("oleaf-gameplay-ui-")) {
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
import "./gameplay-final.css";
const makeStream = () => {
  const canvas = document.createElement("canvas");
  canvas.width=320; canvas.height=180;
  const context=canvas.getContext("2d"); context.fillStyle="green"; context.fillRect(0,0,320,180);
  const stream=canvas.captureStream(0); stream.getVideoTracks()[0].requestFrame();
  return stream;
};
const stream=makeStream(), camera=makeStream();
const person={id:"p",name:"Tina",initials:"TI",color:"red"}, me={...person,id:"me",name:"Teste"};
const room={id:"r",name:"Sala teste",people:[me,person,{id:"waiting",name:"Lia",initials:"LI",color:"blue"}],ownerId:"p"};
const shares=[{id:"screen",kind:"screen",stream,sourceName:"Monitor"},{id:"camera",kind:"camera",stream:camera,sourceName:"Câmera"}].map(s=>({...s,peerId:"p",roomId:"r",name:"Tina"}));
const desktop={
 listSources:async()=>[{id:"w",name:"Janela sintética",type:"window",thumbnail:"data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="}],
 listAudioApps:async()=>[{name:"test.exe",label:"Teste",playing:true}]
};
function Fixture(){
 const [motion,setMotion]=useState(true);
  const [stats,setStats]=useState(false);
 const [joined,setJoined]=useState(false),[stoppedIds,stop]=useState([]),[miniId,mini]=useState(),[opener,open]=useState(null);
 return <div className="v-page o-call-page" style={{height:650}}>
  <button id="motion" onClick={()=>setMotion(value=>!value)}>Movimento</button>
  <button id="picker" onClick={e=>open(e.currentTarget)}>Seletor</button>
   <button id="stats" onClick={()=>setStats(v=>!v)}>Estatísticas</button>
   <CallView showStats={stats} joined={joined} alreadyJoined onEnter={()=>setJoined(true)} room={room} selfId="me" onRooms={()=>{}} onLeave={()=>{}}
    onRetryMedia={async id=>{window.__retryTargets??=[];window.__retryTargets.push(id??null);}}
   capture={{stream:null,pending:false,error:"",source:null,route:null}} onShare={e=>open(e.currentTarget)} onStop={()=>{}} roomBusy={false}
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
    await js("document.querySelector('.o-stage').dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse'}))");
    await sleep(400);
    assert.equal(await js("document.querySelector('.o-player-controls [aria-label=\"Mais opções\"]')"),null,'obsolete three-dot button remains in toolbar');
    await js("document.querySelector('.o-stage').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:150,clientY:160}))");
    await wait("document.querySelector('.o-context-player summary')?.textContent==='Diagnóstico da conexão'",'diagnostics unavailable from stage context menu');
    await escape();await sleep(200);
    await js("document.querySelector('.o-video-tile').dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true,cancelable:true}))");
    await wait("!!document.querySelector('.o-context-player summary')",'keyboard context menu lost diagnostics');
    await escape();await sleep(200);
    await sleep(1800);
    await wait("getComputedStyle(document.querySelector('.o-player-controls')).opacity==='0'",'toolbar failed to finish its inactivity fade');
    if(await js("getComputedStyle(document.querySelector('.o-player-controls')).opacity!=='0'"))console.log(await js("(()=>{const e=document.querySelector('.o-player-controls'),matches=[];function walk(rules){for(const r of rules){if(r.conditionText&&!matchMedia(r.conditionText).matches)continue;if(r.selectorText&&r.style.opacity&&e.matches(r.selectorText))matches.push([r.selectorText,r.style.opacity]);if(r.cssRules)walk(r.cssRules);}}for(const s of document.styleSheets)walk(s.cssRules);return {rules:matches,popups:[...document.querySelectorAll('.o-source-popup')].map(p=>p.dataset.open)}})()"));
    assert.equal(await js("getComputedStyle(document.querySelector('.o-player-controls')).opacity"),'0','pointer click focus leaves toolbar permanently visible '+JSON.stringify(await js("({active:document.querySelector('.o-stage').dataset.controlsActive,menu:document.querySelector('.o-stage').dataset.menuOpen,focus:document.activeElement?.outerHTML.slice(0,180),visible:document.activeElement?.matches(':focus-visible')})")));
    assert.equal(await js("document.querySelector('.o-stage-info')"),null,'fixed header should be removed when stats are off');
    assert.equal(await js("document.querySelector('.o-video-label')"),null,'fixed source label should be removed');
    await wait("document.querySelector('.o-video-tile video')?.videoWidth>0",'video metadata');
    await click('#stats');
    await wait("document.querySelector('.o-stage-info')?.textContent.includes('320 × 180')",'enabling stats on existing video missed dimensions');
    await click('#stats');
    assert.equal(await js("document.querySelectorAll('.o-person-tile').length"),2,'non-transmitting participants missing from stage');
    for(let cycle=0;cycle<2;cycle++) {
      await click(tile);
      await wait("!!document.querySelector('.o-videos.focus')",'stream click did not focus');
      assert.equal(await js("!!document.fullscreenElement"),false,'focusing entered fullscreen');
      await click(tile);
      await wait("!!document.querySelector('.o-videos.grid')",'second stream click must return to grid');
      assert.equal(await js("!!document.fullscreenElement"),false,'second stream click entered fullscreen');
    }
    await click('.o-person-tile');
    await wait("!!document.querySelector('.o-videos.focus')",'person click did not focus');
    await click('.o-person-tile');
    await wait("!!document.querySelector('.o-videos.grid')",'second person click must return to grid');
    assert.equal(await js("!!document.fullscreenElement"),false,'person click entered fullscreen');
    for(const key of ['Enter',' ']) {
      await js("document.querySelector('.o-video-tile').dispatchEvent(new KeyboardEvent('keydown',{key:"+JSON.stringify(key)+",bubbles:true,cancelable:true}))");
      await wait("!!document.querySelector('.o-videos.focus')",'keyboard did not focus stream');
      assert.equal(await js("document.querySelector('.o-video-tile').tabIndex"),0,'focused stream is not keyboard reachable');
      await js("document.querySelector('.o-video-tile').dispatchEvent(new KeyboardEvent('keydown',{key:"+JSON.stringify(key)+",bubbles:true,cancelable:true}))");
      await wait("!!document.querySelector('.o-videos.grid')",'keyboard did not return to grid');
      assert.equal(await js("!!document.fullscreenElement"),false,'keyboard entered fullscreen');
    }
    await js("document.querySelector('[aria-label^=\"Quem está assistindo\"]').focus()");
    assert.equal(await js("document.querySelectorAll('.o-source-popup[data-open=true]').length"),0,'focus must not open viewer panel');
    await js("document.querySelector('[aria-label^=\"Quem está assistindo\"]').dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse'}))");
    assert.equal(await js("document.querySelectorAll('.o-source-popup[data-open=true]').length"),0,'hover must not open viewer panel');
    window.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});window.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});
    await js("document.querySelector('.o-video-tile').focus()");await sleep(60);
    assert.equal(await js("getComputedStyle(document.querySelector('.o-video-tile .o-source-controls')).visibility"),'visible','grid keyboard focus hides individual controls');
    window.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});window.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});
    await wait("document.activeElement===document.querySelector('.o-video-tile .o-source-controls button')",'Tab cannot enter source controls');
    await js("document.querySelector('.o-stage').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:150,clientY:160}))");
    assert.equal(await js("[...document.querySelectorAll('.o-player-menu button')].some(b=>/Tela cheia|Mini player|Silenciar/.test(b.textContent))"),false,'room menu duplicates source controls');
    await js("[...document.querySelectorAll('.o-player-menu button')].find(b=>b.textContent==='Reconectar mídia').click()");await sleep(180);
    assert.equal(await js("window.__retryTargets.at(-1)"),null,'room retry wrongly targets healthy selected stream');
    await js("document.querySelector('.o-video-tile').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:150,clientY:160}))");
    await js("[...document.querySelectorAll('.o-context-player button')].find(b=>b.textContent==='Reconectar esta transmissão').click()");await sleep(180);
    assert.equal(await js("window.__retryTargets.at(-1)"),'p','source retry did not target publisher');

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
    await js("window.__beforeFullscreenVideo=document.querySelector('.o-video-tile video');void 0");
    await click(tile+" [aria-label='Tela cheia']");
    await wait("!!document.fullscreenElement && !!document.querySelector('.o-source-controls [aria-label=\"Sair da tela cheia\"]')","fullscreen state did not synchronize");
    assert.equal(await js("window.__beforeFullscreenVideo===document.querySelector('.o-video-tile video')"),true,'fullscreen entry recreated video');
    await click('.o-player-controls [aria-label="Compartilhar tela"]');
    await wait("!!document.querySelector('.o-share-modal')",'share modal did not open in fullscreen');
    assert.equal(await js("document.fullscreenElement.contains(document.querySelector('.o-share-modal'))"),true,'fullscreen modal is outside visible root');
    await escape(); await wait("!document.querySelector('.o-share-modal')",'fullscreen modal dismissal');
    await js("document.exitFullscreen()");
    await wait("!document.fullscreenElement","fullscreen did not exit");
    assert.equal(await js("document.querySelector('.o-player-controls [aria-label=\"Tela cheia\"]')"),null);
    assert.equal(await js("window.__beforeFullscreenVideo===document.querySelector('.o-video-tile video')"),true,'fullscreen recreated video');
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
    console.log("Passed gameplay UI: no three-dot toolbar button, context diagnostics/recovery, keyboard menu, optional stats, participant cards, click-only panels, focus/grid toggle, fullscreen continuity/modal, source selection and height.");
  } finally {
    window.destroy();
  }
}

app.whenReady().then(run).then(()=>app.exit(0),error=>{console.error(error);app.exit(1);});
