import {it,expect} from "vitest";
import {createRequire} from "node:module";
const {normalizeTrayAppearance}=createRequire(import.meta.url)("../preview-tray.cjs");
it("accepts the active palette for all four modes instead of a fixed red brand",()=>{
 for(const theme of ["dark","ultra","light","secret"]){
  expect(normalizeTrayAppearance({theme,accent:"#EBC469",onAccent:"#141414"})).toEqual({theme,accent:"#EBC469",onAccent:"#141414"});
 }
});
it("rejects CSS injection, malformed colors and unavailable theme names",()=>{
 expect(normalizeTrayAppearance({theme:"fake",accent:"url(https://example.com)",onAccent:"red"})).toEqual({theme:"dark",accent:"#7ED491",onAccent:"#141414"});
 expect(normalizeTrayAppearance()).toEqual({theme:"dark",accent:"#7ED491",onAccent:"#141414"});
});
