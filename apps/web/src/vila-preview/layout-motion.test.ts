import {it,expect,vi} from 'vitest';
import {motionDelta,visibleBox,finishAnimations,uiMotion} from './layout-motion';
it('preserves inherited DOMRect dimensions, interrupted scale and translation',()=>{
  const rect=Object.create({get left(){return 10;},get top(){return 20;},get width(){return 80;},get height(){return 40;}});
  expect(visibleBox(rect,2,3)).toEqual({left:12,top:23,width:80,height:40});
  expect(visibleBox(rect,2,3,{m11:.5,m22:2,m41:-4,m42:5})).toEqual({left:8,top:28,width:40,height:80});
});
it('computes resize/translation from the previous visible frame',()=>{
  expect(motionDelta({left:10,top:30,width:100,height:60},{left:110,top:50,width:200,height:120})).toEqual({x:-100,y:-20,sx:.5,sy:.5});
  expect(motionDelta({left:0,top:0,width:0,height:1},{left:0,top:0,width:0,height:1})).toBeNull();
});
it('finishes outstanding motion when preferences change, even if a frame was cancelled',()=>{
  const first={finish:vi.fn(()=>{throw Error('cancelled')}),cancel:vi.fn()},second={finish:vi.fn(),cancel:vi.fn()};
  finishAnimations([first,second] as unknown as Animation[]);
  expect(first.cancel).toHaveBeenCalledOnce();expect(second.finish).toHaveBeenCalledOnce();
  expect(uiMotion.panel).toBeGreaterThanOrEqual(200);expect(uiMotion.menu).toBeLessThanOrEqual(200);
});
