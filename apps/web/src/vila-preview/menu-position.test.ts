import {it,expect} from "vitest";
import {placeCursorMenu} from "./menu-position";
it("opens at the mouse coordinates when there is room, instead of a fixed editor offset",()=>{
 expect(placeCursorMenu({x:784,y:351},{width:180,height:200},{width:1920,height:1080})).toEqual({left:784,top:351});
});
it("only moves a menu to keep it inside the viewport",()=>{
 expect(placeCursorMenu({x:1900,y:1040},{width:180,height:200},{width:1920,height:1080})).toEqual({left:1732,top:872});
 expect(placeCursorMenu({x:0,y:0},{width:180,height:200},{width:1920,height:1080})).toEqual({left:8,top:8});
});
