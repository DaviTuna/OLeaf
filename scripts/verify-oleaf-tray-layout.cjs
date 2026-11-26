const {app,BrowserWindow,nativeImage,screen,ipcMain}=require('electron');
const {EventEmitter}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-tray-layout-'));
app.setPath('userData',profile);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
app.whenReady().then(async()=>{
 const {registerTray}=require(process.env.OLEAF_TRAY_LAYOUT_MODULE||'../apps/desktop/preview-tray.cjs');
 const area=screen.getPrimaryDisplay().workArea;
 let cursor={x:area.x+area.width-120,y:area.y+area.height-60},tray,popup,visible=false,shows=0;
 const handlers=new Map(),layoutMessages=[];
 class Icon extends EventEmitter{constructor(){super();tray=this;}setToolTip(){}getBounds(){return{x:0,y:0,width:20,height:20};}destroy(){}}
 const owner=new BrowserWindow({show:false});
 function HiddenPopup(options){popup=new BrowserWindow(options);popup.show=()=>{visible=true;shows++;};popup.hide=()=>{visible=false;};popup.isVisible=()=>visible;popup.focus=()=>{};return popup;}
 registerTray({app,window:owner,Tray:Icon,BrowserWindow:HiddenPopup,nativeImage,screen:{getCursorScreenPoint:()=>({...cursor}),getDisplayNearestPoint:p=>screen.getDisplayNearestPoint(p)},ipcMain:{on:(name,fn)=>ipcMain.on(name,(event,value)=>{if(name==='oleaf:tray:layout')layoutMessages.push(value);fn(event,value);}),handle:(name,fn)=>handlers.set(name,fn)}});
 const wait=async(test,label)=>{for(let n=0;n<180;n++){if(await test())return;await delay(25);}throw Error(label);};
 const geometry=async()=>({bounds:popup.getBounds(),menu:await popup.webContents.executeJavaScript("(()=>{const r=document.querySelector('.menu').getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height,left:r.left,right:r.right}})()")});
 const checks=[];
 tray.emit('right-click');await wait(()=>visible,'popup did not become ready');await popup.webContents.insertCSS('.menu{animation:none!important}');await delay(250);
 const idle=await geometry();
 assert.ok(Math.abs(idle.bounds.y+idle.menu.bottom-cursor.y)<=2,JSON.stringify({cursor,idle}));
 assert.ok(idle.bounds.height-idle.menu.bottom<=10,'idle popup has excess transparent tail');checks.push('Visible idle panel ends at the captured click, without a transparent tail');
 const event={sender:owner.webContents,senderFrame:owner.webContents.mainFrame};
 handlers.get('oleaf:tray:status')(event,{rooms:1,screen:true,camera:true,roomName:'Sala de teste'});
 await wait(async()=>{const g=await geometry();return g.bounds.height>idle.bounds.height&&g.menu.bottom<=g.bounds.height;},'active tray content clipped');await delay(220);
 const active=await geometry();assert.ok(Math.abs(active.bounds.y+active.menu.bottom-cursor.y)<=2);checks.push('Activity resizes and reanchors the real native popup without clipping');
 const variants=[];
 for(const [screenOn,cameraOn] of [[false,false],[true,false],[false,true]]){
   handlers.get('oleaf:tray:status')(event,{rooms:1,screen:screenOn,camera:cameraOn,roomName:'Nome longo da sala para testar o tamanho'});
   await wait(async()=>{
     const content=await popup.webContents.executeJavaScript("({screen:!document.querySelector('#screen').classList.contains('off'),camera:!document.querySelector('#camera').classList.contains('off')})");
     const g=await geometry();return content.screen===screenOn&&content.camera===cameraOn&&g.menu.bottom<=g.bounds.height&&g.bounds.height-g.menu.bottom<=10;
   },'status variant not measured').catch(async error=>{console.error(JSON.stringify({screenOn,cameraOn,geometry:await geometry(),content:await popup.webContents.executeJavaScript("({height:innerHeight,menuScroll:document.querySelector('.menu').scrollHeight,screen:document.querySelector('#screen').className,camera:document.querySelector('#camera').className})")}));throw error;});
   const g=await geometry();assert.ok(Math.abs(g.bounds.y+g.menu.bottom-cursor.y)<=2);variants.push({screenOn,cameraOn,...g});
 }
 checks.push('Room-only, screen-only and camera-only states fit their measured content');
 handlers.get('oleaf:tray:status')(event,{rooms:0,screen:false,camera:false});
 await wait(()=>popup.getBounds().height===idle.bounds.height,'idle panel did not shrink');checks.push('Returning to idle removes excess transparent area');
 tray.emit('right-click');assert.equal(visible,false);cursor={x:area.x+30,y:area.y+30};tray.emit('right-click');await wait(()=>visible,'reopen failed');await delay(220);
 const upper=await geometry();assert.ok(Math.abs(upper.bounds.y+upper.menu.top-cursor.y)<=2);assert.ok(Math.abs(upper.bounds.x+upper.menu.left-cursor.x)<=2);checks.push('Reopen uses the new cursor and opens below when space exists');
 const count=layoutMessages.length;await delay(150);assert.equal(layoutMessages.length,count);assert.ok(count<=28);checks.push('Layout exchange settles without a resize or IPC loop');
 const output=path.resolve(__dirname,'../../../outputs/oleaf-tray-039');fs.mkdirSync(output,{recursive:true});
 fs.writeFileSync(path.join(output,process.env.OLEAF_TRAY_LAYOUT_RESULT||'native-layout.json'),JSON.stringify({checks,idle,active,variants,upper,shows,layoutMessages:count,hidden:true,isolated:true},null,2));console.log(JSON.stringify({passed:checks.length,idle:idle.bounds.height,active:active.bounds.height,layoutMessages:count,hidden:true}));
 popup.destroy();owner.destroy();app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
process.on('exit',()=>console.log('Finished task-owned tray layout profile:',profile));
