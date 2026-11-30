import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {describe,it,expect,vi} from "vitest";
const {registerDirectIPC}=createRequire(import.meta.url)("../preview-direct-ipc.cjs");
describe("banner integral pela ponte desktop",()=>{
 it.each(["oleaf:direct:authorize","oleaf:direct:update-saved"])("%s aceita banner completo e rejeita envelope excessivo",async channel=>{
  const handlers=new Map<string,Function>(),url="http://127.0.0.1:1234/preview.html";
  const window={isDestroyed:()=>false,webContents:{mainFrame:{url}}};
  const runtime={authorizeRoomMutation:vi.fn(async value=>value),updateSavedRoom:vi.fn(async value=>value)};
  registerDirectIPC({handle:(key:string,fn:Function)=>handlers.set(key,fn)},()=>window,()=>url,runtime);
  const event={sender:window.webContents,senderFrame:window.webContents.mainFrame};
  const banner="data:image/jpeg;base64,"+readFileSync(new URL("../../web/public/oleaf/forest-home.jpg",import.meta.url)).toString("base64");
  const payload={roomId:"room",action:"update",input:{name:"Sala teste",description:"",kind:"screen",visual:{banner,bannerFraming:{x:.2,y:.5,zoom:1}}}};
  expect(JSON.stringify(payload).length).toBeGreaterThan(128*1024);
  const result=await handlers.get(channel)!(event,payload);
  expect(result.input.visual.banner===banner).toBe(true);
  await expect(handlers.get(channel)!(event,{...payload,excess:"a".repeat(640*1024)})).rejects.toThrow();
  await expect(handlers.get(channel)!({...event,senderFrame:{}},payload)).rejects.toThrow("Origem");
 });
});
