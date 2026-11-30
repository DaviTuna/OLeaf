import {expect,it} from "vitest";
import {containedVideoRect} from "./video-geometry";
it("ancora identificação e controles na mesma imagem sem contar barras de letterbox",()=>{
 expect(containedVideoRect(1400,980,1920,1080)).toEqual({x:0,y:96.25,width:1400,height:787.5});
 expect(containedVideoRect(1920,1080,1920,1080)).toEqual({x:0,y:0,width:1920,height:1080});
 expect(containedVideoRect(320,180,0,0)).toEqual({x:0,y:0,width:320,height:180});
});
