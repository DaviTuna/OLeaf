const {app,BrowserWindow,nativeImage,screen,ipcMain}=require('electron');
const {EventEmitter}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'oleaf-tray-composition-'));
app.setPath('userData',profile);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
app.whenReady().then(async()=>{
 const {registerTray}=require(process.env.OLEAF_TRAY_LAYOUT_MODULE||'../apps/desktop/preview-tray.cjs');
 const area=screen.getPrimaryDisplay().workArea;
 let tray,popup,visible=false,start=0,painted;const timings=[],handlers=new Map();let boundsCalls=0,options;
 class Icon extends EventEmitter{constructor(){super();tray=this;}setToolTip(){}getBounds(){return{x:0,y:0,width:20,height:20};}destroy(){}}
 const owner=new BrowserWindow({show:false});let ownerShows=0;owner.show=()=>{ownerShows++;};owner.focus=()=>{};
 function HiddenPopup(input){
  options=input;popup=new BrowserWindow({...input,webPreferences:{...input.webPreferences,offscreen:true,backgroundThrottling:false}});
  popup.webContents.on('paint',(_event,_rect,image)=>{painted=image;});
  const setBounds=popup.setBounds.bind(popup);popup.setBounds=b=>{boundsCalls++;setBounds(b);};
  popup.show=()=>{visible=true;timings.push(performance.now()-start);};popup.hide=()=>{visible=false;};popup.isVisible=()=>visible;popup.focus=()=>{};return popup;
 }
 registerTray({app,window:owner,Tray:Icon,BrowserWindow:HiddenPopup,nativeImage,screen:{getCursorScreenPoint:()=>({x:area.x+300,y:area.y+300}),getDisplayNearestPoint:p=>screen.getDisplayNearestPoint(p)},ipcMain:{on:(name,fn)=>ipcMain.on(name,fn),handle:(name,fn)=>handlers.set(name,fn)}});
 const wait=async(test,label)=>{for(let n=0;n<200;n++){if(await test())return;await delay(20);}throw Error(label);};
 const baseline=process.env.OLEAF_TRAY_BASELINE==='1';
 if(!baseline){owner.webContents.emit('did-finish-load');await wait(()=>popup&&!popup.webContents.isLoading(),'idle preparation did not finish');}
 start=performance.now();tray.emit('right-click');await wait(()=>visible,'menu did not become ready');
 popup.webContents.startPainting();popup.webContents.invalidate();
 await wait(()=>painted&&!painted.isEmpty(),'offscreen paint missing');await delay(300);
 const screenshot=painted;const bitmap=screenshot.toBitmap(),size=screenshot.getSize();
 const alpha=(x,y)=>bitmap[(y*size.width+x)*4+3];
 const sides=[1,3,5].flatMap(x=>[alpha(x,Math.floor(size.height/2)),alpha(size.width-1-x,Math.floor(size.height/2))]);
 const centerAlpha=alpha(Math.floor(size.width/2),Math.floor(size.height/2));assert.ok(centerAlpha>200,'capture must contain an opaque menu');
 const event={sender:owner.webContents,senderFrame:owner.webContents.mainFrame};
 handlers.get('oleaf:tray:status')(event,{rooms:1,screen:true,roomName:'Teste'});await delay(100);
 const before=boundsCalls;for(let i=0;i<100;i++)handlers.get('oleaf:tray:status')(event,{rooms:1,screen:true,roomName:'Teste'});await delay(100);
 const duplicateBounds=boundsCalls-before;
 for(let i=0;i<5;i++){tray.emit('right-click');start=performance.now();tray.emit('right-click');await wait(()=>visible,'reopen failed');}
 if(!baseline){
  assert.equal(Math.max(...sides),0,'side margins must be transparent without a clipped shadow');
  assert.equal(duplicateBounds,0,'unchanged status must not resize the native window');
  assert.equal(options.hasShadow,false);assert.equal(options.thickFrame,false);
  tray.emit('click');assert.equal(ownerShows,1);assert.equal(visible,false);
 }
 const result={baseline,hidden:true,isolated:true,centerAlpha,sideAlpha:sides,duplicateBounds,coldOpenMs:timings[0],warmOpenMs:timings.slice(1),nativeShadow:options.hasShadow??'default',nativeThickFrame:options.thickFrame??'default'};
 const output=path.resolve(__dirname,'../../../outputs/oleaf-tray-039');fs.mkdirSync(output,{recursive:true});
 fs.writeFileSync(path.join(output,process.env.OLEAF_TRAY_COMPOSITION_RESULT||'composition.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 popup.destroy();owner.destroy();app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
process.on('exit',()=>console.log('Finished task-owned composition profile:',profile));
