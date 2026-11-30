import {it,expect,vi} from "vitest";
import {AnchoredMenuMotion} from "./anchored-menu-motion";
it("usa tempos curtos e cancela a entrada se fechar imediatamente", async()=>{
 const animations:any[]=[];
 const node={getBoundingClientRect:()=>({left:100,top:100,width:300,height:180}),animate:vi.fn((_frames,options)=>{
   let resolve!:()=>void,reject!:(e?:unknown)=>void;
   const animation={options,finished:new Promise<void>((yes,no)=>{resolve=yes;reject=no;}),cancel:vi.fn(()=>reject()),finish:()=>resolve()};
   animations.push(animation);return animation;
 })} as unknown as HTMLElement;
 vi.stubGlobal("getComputedStyle",()=>({opacity:"0.5",transform:"translateY(3px)"}));
 const opener={getBoundingClientRect:()=>({left:100,top:300,width:36,height:36})} as HTMLElement;
 const motion=new AnchoredMenuMotion(node,opener,true);
 motion.open();expect(animations[0].options.duration).toBe(180);
 const closing=motion.close();expect(animations[0].cancel).toHaveBeenCalled();
 expect(animations[1].options.duration).toBe(120);animations[1].finish();await expect(closing).resolves.toBe(true);
 motion.destroy();vi.unstubAllGlobals();
});
