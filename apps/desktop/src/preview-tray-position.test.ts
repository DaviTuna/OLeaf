import {it, expect, vi} from 'vitest';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
const {registerTray}=createRequire(import.meta.url)('../preview-tray.cjs');

function harness(cursor={x:1300,y:500}, area={x:0,y:0,width:1920,height:1040}, delayed=false, automatic=true) {
  let tray!:EventEmitter, popup:any, finishLoad!:()=>void, failLoad!:(reason:Error)=>void, height=234;
  const responses:(()=>void)[]=[];
  const contents=()=>{
    const wc=Object.assign(new EventEmitter(),{mainFrame:{},send:vi.fn(),setWindowOpenHandler:vi.fn()});
    wc.send=vi.fn((name,value)=>{
      if(name!=='oleaf:tray:status')return;
      const measured=height;
      const respond=()=>ipc.emit('oleaf:tray:layout',{sender:wc,senderFrame:wc.mainFrame},{revision:value.layoutRevision,height:measured});
      if(automatic)respond();else responses.push(respond);
    });return wc;
  };
  class Popup extends EventEmitter {
    visible=false;destroyed=false;webContents=contents();bounds:any;
    constructor(public options:any){super();popup=this;}
    loadFile(){return delayed?new Promise<void>((resolve,reject)=>{finishLoad=resolve;failLoad=reject;}):Promise.resolve();}
    isDestroyed(){return this.destroyed;}isVisible(){return this.visible;}
    destroy(){this.destroyed=true;this.visible=false;this.emit('closed');}
    hide(){this.visible=false;}show(){this.visible=true;}focus(){}
    setBounds=vi.fn((bounds:any)=>{this.bounds=bounds;});
  }
  class Icon extends EventEmitter {
    constructor(){super();tray=this;}setToolTip(){}
    getBounds(){return {x:990,y:720,width:20,height:20};}
  }
  const screen={getCursorScreenPoint:vi.fn(()=>({...cursor})),getDisplayNearestPoint:vi.fn(()=>({workArea:area,scaleFactor:1.5}))};
  const ipc=Object.assign(new EventEmitter(),{handle:vi.fn()});
  const owner=Object.assign(new EventEmitter(),{isDestroyed:()=>false,isMinimized:()=>false,restore:vi.fn(),show:vi.fn(),focus:vi.fn(),webContents:contents()});
  const app=new EventEmitter();
  registerTray({app,window:owner,Tray:Icon,BrowserWindow:Popup,nativeImage:{createFromPath:()=>({resize:()=>({})})},screen,ipcMain:ipc});
  return {tray,screen,owner,app,open:()=>popup,finish:()=>finishLoad(),fail:()=>failLoad(Error('load failed')),cursor,responses,ipc,
    setHeight:(value:number)=>height=value,
    status:(value:unknown)=>ipc.handle.mock.calls.find(c=>c[0]==='oleaf:tray:status')![1]({sender:owner.webContents,senderFrame:owner.webContents.mainFrame},value)};
}

it('anchors to the cursor captured on click, before asynchronous menu loading',async()=>{
  const h=harness(undefined,undefined,true);
  h.tray.emit('right-click');
  h.cursor.x=200;h.cursor.y=100;
  h.finish();await flush();
  expect(h.open().bounds).toEqual({x:1292,y:492,width:320,height:234});
  expect(h.screen.getDisplayNearestPoint).toHaveBeenCalledWith({x:1300,y:500});
});

it.each([
  [{x:1830,y:1000},{x:0,y:0,width:1920,height:1040},{x:1600,y:774}],
  [{x:20,y:20},{x:0,y:0,width:1920,height:1040},{x:12,y:12}],
  [{x:-1500,y:120},{x:-1600,y:0,width:1600,height:900},{x:-1508,y:112}],
  [{x:2100,y:-800},{x:1920,y:-900,width:1280,height:860},{x:2092,y:-808}],
])('opens near the click within its display work area: %j',async(cursor,area,expected)=>{
  const h=harness(cursor,area);h.tray.emit('right-click');await flush();
  expect(h.open().bounds).toEqual({...expected,width:320,height:234});
  expect(h.screen.getDisplayNearestPoint).toHaveBeenCalledWith(cursor);
});

it('waits for a measured layout before showing and ignores cancelled or foreign replies',async()=>{
 const h=harness(undefined,undefined,false,false);h.tray.emit('right-click');await flush();
 expect(h.open().visible).toBe(false);
 h.ipc.emit('oleaf:tray:layout',{sender:{},senderFrame:{}},{revision:1,height:234});
 expect(h.open().bounds).toBeUndefined();
 h.tray.emit('right-click');h.responses[0]!();expect(h.open().visible).toBe(false);
});
it('serializes rapid opening and closing while the page is loading',async()=>{
 const h=harness(undefined,undefined,true);h.tray.emit('right-click');h.tray.emit('right-click');
 h.finish();await flush();expect(h.open().visible).toBe(false);
 h.tray.emit('right-click');await flush();expect(h.open().visible).toBe(true);
});
it('does not show a stale reply during a reopen before the new layout is requested',async()=>{
 const h=harness(undefined,undefined,false,false);h.tray.emit('right-click');await flush();
 h.tray.emit('right-click');h.tray.emit('right-click');h.responses[0]!();expect(h.open().visible).toBe(false);
 await flush();h.responses[1]!();expect(h.open().visible).toBe(true);
});
it('reanchors to measured changes in status and ignores an older layout response',async()=>{
 const h=harness({x:900,y:1000},undefined,false,false);h.tray.emit('right-click');await flush();
 h.setHeight(446);h.status({rooms:1,screen:true,camera:true});
 h.responses[0]!();expect(h.open().visible).toBe(false);
 h.responses[1]!();expect(h.open().bounds).toEqual({x:892,y:562,width:320,height:446});
 h.setHeight(234);h.status({rooms:0});h.responses[2]!();expect(h.open().bounds.y+234-8).toBe(1000);
});
it('clamps measured content to a short monitor and rejects invalid reported sizes',async()=>{
 const h=harness({x:250,y:200},{x:0,y:0,width:500,height:300},false,false);h.tray.emit('right-click');await flush();
 const event={sender:h.open().webContents,senderFrame:h.open().webContents.mainFrame};
 for(const height of [-10,NaN,Infinity,3000,230.5])h.ipc.emit('oleaf:tray:layout',event,{revision:1,height});
 expect(h.open().bounds).toBeUndefined();
 h.ipc.emit('oleaf:tray:layout',event,{revision:1,height:446});
 expect(h.open().bounds).toEqual({x:180,y:0,width:320,height:300});
});

it('left click opens the app without creating a menu renderer',()=>{
 const h=harness();h.tray.emit('click');
 expect(h.owner.show).toHaveBeenCalledOnce();expect(h.owner.focus).toHaveBeenCalledOnce();
 expect(h.open()).toBeUndefined();
});
it('left click cancels a pending right-click menu while restoring the app',async()=>{
 const h=harness(undefined,undefined,true);h.tray.emit('right-click');h.tray.emit('click');
 h.finish();await flush();
 expect(h.owner.show).toHaveBeenCalledOnce();expect(h.open().visible).toBe(false);
});
it('uses an alpha window without Windows shadow or frame animations',async()=>{
 const h=harness();h.tray.emit('right-click');await flush();
 expect(h.open().options).toMatchObject({transparent:true,frame:false,hasShadow:false,thickFrame:false,backgroundColor:'#00000000'});
});
it('does not repeat renderer layout work for unchanged normalized status',async()=>{
 const h=harness();h.tray.emit('right-click');await flush();
 h.status({rooms:1,screen:true,roomName:'Sala'});
 const sends=h.open().webContents.send.mock.calls.length,bounds=h.open().setBounds.mock.calls.length;
 for(let n=0;n<100;n++)h.status({rooms:1,screen:true,camera:false,roomName:'Sala',audio:false,ignored:n});
 expect(h.open().webContents.send).toHaveBeenCalledTimes(sends);
 expect(h.open().setBounds).toHaveBeenCalledTimes(bounds);
});
it('does not repeat native bounds updates for the same measured geometry',async()=>{
 const h=harness();h.tray.emit('right-click');await flush();
 const popup=h.open(),event={sender:popup.webContents,senderFrame:popup.webContents.mainFrame};
 const revision=popup.webContents.send.mock.calls.filter((call:any[])=>call[0]==='oleaf:tray:status').at(-1)![1].layoutRevision;
 for(let n=0;n<100;n++)h.ipc.emit('oleaf:tray:layout',event,{revision,height:234});
 expect(popup.setBounds).toHaveBeenCalledOnce();
});
it('prepares one hidden menu after the main page loads, without stealing focus',async()=>{
 vi.useFakeTimers();try{
  const h=harness();h.owner.webContents.emit('did-finish-load');
  expect(h.open()).toBeUndefined();await vi.advanceTimersByTimeAsync(1500);
  expect(h.open()).toBeDefined();expect(h.open().visible).toBe(false);
  expect(h.owner.show).not.toHaveBeenCalled();expect(h.open().bounds).toBeUndefined();
  const prepared=h.open();h.tray.emit('right-click');await flush();
  expect(h.open()).toBe(prepared);expect(prepared.visible).toBe(true);
 }finally{vi.useRealTimers();}
});
it('cancels idle preparation when quitting before its timer fires',async()=>{
 vi.useFakeTimers();try{
  const h=harness();h.owner.webContents.emit('did-finish-load');h.app.emit('before-quit');
  await vi.advanceTimersByTimeAsync(1500);h.tray.emit('right-click');
  expect(h.open()).toBeUndefined();
 }finally{vi.useRealTimers();}
});
it('recovers from an idle load failure on the next right click',async()=>{
 vi.useFakeTimers();try{
  const h=harness(undefined,undefined,true);h.owner.webContents.emit('did-finish-load');
  await vi.advanceTimersByTimeAsync(1500);const failed=h.open();h.fail();await flush();
  expect(failed.destroyed).toBe(true);
  h.tray.emit('right-click');h.finish();await flush();
  expect(h.open()).not.toBe(failed);expect(h.open().visible).toBe(true);
 }finally{vi.useRealTimers();}
});

async function flush(){await Promise.resolve();await Promise.resolve();}
