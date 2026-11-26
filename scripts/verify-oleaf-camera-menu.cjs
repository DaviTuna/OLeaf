const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const web=path.resolve(__dirname,'../apps/web');
const esbuild=require(require.resolve('esbuild',{paths:[path.dirname(require.resolve('vite/package.json',{paths:[web]}))]}));
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-camera-menu-'));
app.setPath('userData',path.join(directory,'profile'));app.disableHardwareAcceleration();
const fixture=`
import React,{useState} from 'react';import{createRoot}from'react-dom/client';
import{CallView}from'./CallView';import{CameraPanel}from'./CameraPanel';
import './tokens.css';import './preview.css';import './oleaf.css';import './media-final.css';import './gameplay-final.css';
Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{enumerateDevices:async()=>[
 {kind:'videoinput',deviceId:'',label:''},{kind:'videoinput',deviceId:'camera-a',label:'Câmera de teste'}],addEventListener(){},removeEventListener(){}}});
const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;canvas.getContext('2d').fillRect(0,0,320,180);const stream=canvas.captureStream(0);
const person={id:'peer',name:'Teste',initials:'TE',color:'gold'},room={id:'room',name:'Sala',ownerId:'peer',people:[person]};
const camera={start:async()=>{window.__cameraStarts++;throw Error('No real camera access permitted in fixture');}};window.__cameraStarts=0;
function Fixture(){const[opener,setOpener]=useState(null),[closing,setClosing]=useState(false),[motion,setMotion]=useState(true);
 return <div className="v-page o-call-page" style={{height:680}}><button id="motion" onClick={()=>setMotion(v=>!v)}>Movimento</button>
 <CallView room={room} selfId="self" joined capture={{stream:null,pending:false,error:'',source:null,route:null}} roomBusy={false}
 onLeave={()=>{}} onRooms={()=>{}} onShare={()=>{}} onStop={()=>{}} onInvite={()=>{}} onEdit={()=>{}}
 media={{shares:[{id:'remote',peerId:'peer',roomId:'room',name:'Teste',sourceName:'Tela',stream}],peers:[],diagnostics:[],error:''}}
 cameraOptionsOpen={!!opener} onCameraOptions={e=>{if(opener)setClosing(true);else{setClosing(false);setOpener(e.currentTarget);}}}/>
 {opener&&<CameraPanel camera={camera} state={{stream:null,pending:false,error:''}} opener={opener} closeRequested={closing} motion={motion} onClose={()=>setOpener(null)} onPublish={()=>{}}/>}</div>;
}createRoot(document.querySelector('#root')).render(<Fixture/>);`;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
 await esbuild.build({stdin:{contents:fixture,loader:'tsx',resolveDir:path.join(web,'src/vila-preview')},bundle:true,outfile:path.join(directory,'fixture.js'),jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.woff2':'dataurl','.png':'dataurl','.jpg':'dataurl'}});
 fs.writeFileSync(path.join(directory,'index.html'),'<!doctype html><html data-theme="dark"><meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><div id="root"></div><script src="fixture.js"></script>');
 const window=new BrowserWindow({show:false,width:1150,height:820,webPreferences:{sandbox:true,backgroundThrottling:false,offscreen:true}});
 const run=code=>window.webContents.executeJavaScript(code,true),checks=[];
 const wait=async(code,label)=>{for(let n=0;n<160;n++){if(await run(code))return;await delay(25);}throw Error(label);};
 const click=selector=>run('document.querySelector('+JSON.stringify(selector)+').click()');
 await window.loadFile(path.join(directory,'index.html'));await wait("!!document.querySelector('.o-camera-options')",'camera trigger');
 await click('.o-camera-options');await wait("!!document.querySelector('.o-camera-menu')",'camera menu');
 assert.equal(await run("document.querySelector('.o-camera-options').getAttribute('aria-expanded')"),'true','camera trigger must retain open state');
 await delay(1900);
 assert.equal(await run("getComputedStyle(document.querySelector('.o-player-controls')).visibility"),'visible','toolbar vanished while camera menu was open');checks.push('Toolbar stays visible after inactivity while camera options are open');
 assert.equal(await run("(()=>{const menu=document.querySelector('.o-camera-menu').getBoundingClientRect(),button=document.querySelector('.o-camera-options').getBoundingClientRect();return menu.bottom<=button.top-4})()"),true,'camera menu overlaps its own trigger after the toolbar finishes moving');checks.push('Menu remains attached above the visible arrow without overlap');
 assert.equal(await run("document.querySelectorAll('.o-camera-menu [aria-checked=true]').length"),1,'redacted camera identifier created duplicate selection');checks.push('Only one valid camera choice is checked');
 assert.equal(BrowserWindow.getAllWindows().length,1);checks.push('Camera options remain in the same application window');
 await click('.o-camera-options');await wait("!!document.querySelector('.o-camera-menu[inert]')",'toggle did not start animated dismissal');await wait("!document.querySelector('.o-camera-menu')",'camera menu did not close');
 await click('.o-camera-options');await wait("document.querySelector('.o-camera-menu')?.getAnimations().length>0",'camera menu has no browser animation');
 const motion=await run("(()=>{const e=document.querySelector('.o-camera-menu'),a=e.getAnimations()[0];a.pause();a.currentTime=0;const from=e.getBoundingClientRect();a.currentTime=110;const middle=e.getBoundingClientRect();a.finish();return {from:from.width,middle:middle.width,last:a.effect.getKeyframes().at(-1).transform}})()");
 assert.ok(motion.from<50&&motion.middle>motion.from,'entry is not anchored to the arrow');checks.push('Entry grows from the arrow using a native browser animation');
 await run("document.querySelector('.o-camera-menu button').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))");
 await wait("!!document.querySelector('.o-camera-menu[inert]')",'Escape did not animate out');await wait("!document.querySelector('.o-camera-menu')",'Escape dismissal');
 assert.equal(await run("document.activeElement===document.querySelector('.o-camera-options')"),true);checks.push('Toggle and Escape animate dismissal and return focus');
 await click(".o-source-controls [aria-label='Tela cheia']");await wait('!!document.fullscreenElement','fullscreen entry');await click('.o-camera-options');await wait("!!document.querySelector('.o-camera-menu')",'fullscreen camera menu');
 assert.equal(await run("document.fullscreenElement.contains(document.querySelector('.o-camera-menu'))"),true,'camera menu is outside fullscreen root');checks.push('Camera options stay in the visible fullscreen root');
 await click('.o-camera-options');await wait("!document.querySelector('.o-camera-menu')",'fullscreen close');await run('document.exitFullscreen()');await wait('!document.fullscreenElement','fullscreen exit');
 await click('.o-camera-options');await wait("document.querySelector('.o-camera-menu')?.getAnimations().length>0",'interrupted entry');
 const interrupted=await run("(()=>{const e=document.querySelector('.o-camera-menu'),a=e.getAnimations()[0];a.pause();a.currentTime=60;const frame=getComputedStyle(e).transform;e.querySelector('button').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));return frame})()");
 await wait("!!document.querySelector('.o-camera-menu[inert]')",'rapid Escape');
 assert.equal(await run("document.querySelector('.o-camera-menu').getAnimations()[0].effect.getKeyframes()[0].transform"),interrupted,'exit did not preserve the interrupted frame');
 await click('#motion');await wait("!document.querySelector('.o-camera-menu')",'disabling motion left exit pending');checks.push('Rapid Escape preserves the current frame and disabled motion completes dismissal');
 await click('.o-camera-options');await wait("!!document.querySelector('.o-camera-menu')",'motion-off menu');
 assert.equal(await run("document.querySelector('.o-camera-menu').getAnimations().length"),0);checks.push('Disabled motion is respected');
 assert.equal(await run('window.__cameraStarts'),0);checks.push('Opening options never starts or recaptures a camera');
 const out=path.resolve(__dirname,'../../../outputs/oleaf-camera-menu-038');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'camera-menu.json'),JSON.stringify({checks,motion,hidden:true,syntheticVideo:true},null,2));console.log(JSON.stringify({passed:checks.length,motion}));
 window.destroy();app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
process.on('exit',()=>console.log('Finished task-owned camera fixture profile:',directory));
