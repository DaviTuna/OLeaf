import {expect,it,vi} from 'vitest';
import {createMiniDrag} from './mini-drag';
function fixture(){
 const win={screenX:-800,screenY:100,closed:false,moveTo:vi.fn()};
 const host={setPointerCapture:vi.fn(),releasePointerCapture:vi.fn()};
 const drag=createMiniDrag(win);
 const event=(x:number,y:number,interactive=false,button=0)=>({screenX:x,screenY:y,pointerId:2,button,currentTarget:host,target:{closest:()=>interactive?{}:null},preventDefault:vi.fn()});
 return {win,host,drag,event};
}
it('moves the owned popup from any noninteractive surface including its video',()=>{
 const f=fixture();f.drag.down(f.event(200,200));f.drag.move(f.event(240,220));f.drag.up(f.event(240,220));
 expect(f.win.moveTo).toHaveBeenLastCalledWith(-760,120);expect(f.host.releasePointerCapture).toHaveBeenCalledWith(2);
 f.drag.move(f.event(300,300));expect(f.win.moveTo).toHaveBeenCalledOnce();
});
it('keeps controls and right clicks independent of dragging',()=>{
 const f=fixture();f.drag.down(f.event(200,200,true));f.drag.move(f.event(240,220));
 f.drag.down(f.event(200,200,false,2));f.drag.move(f.event(240,220));
 expect(f.win.moveTo).not.toHaveBeenCalled();expect(f.host.setPointerCapture).not.toHaveBeenCalled();
});
it('ignores tiny movement and other pointers, and cancels on lost capture',()=>{
 const f=fixture();f.drag.down(f.event(200,200));f.drag.move(f.event(202,201));
 f.drag.move({...f.event(250,250),pointerId:3});expect(f.win.moveTo).not.toHaveBeenCalled();
 f.drag.cancel();f.drag.move(f.event(250,250));expect(f.win.moveTo).not.toHaveBeenCalled();
});
