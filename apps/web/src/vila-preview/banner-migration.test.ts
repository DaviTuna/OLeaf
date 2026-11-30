import {it,expect} from "vitest";
import {BannerMigration} from "./banner-migration";
it("compartilha a leitura pendente e só conclui após confirmação, inclusive com render cancelado",async()=>{
 const m=new BannerMigration();let finish!:(value:any)=>void,count=0;
 const read=()=>{count++;return new Promise<any>(resolve=>{finish=resolve})};
 const a=m.read("room:old",read),b=m.read("room:old",read);
 expect(count).toBe(1);expect(m.shouldTry("room:old")).toBe(true);
 finish({source:"original",framing:{x:.5,y:.5,zoom:1}});await Promise.all([a,b]);
 expect(m.shouldTry("room:old")).toBe(true);m.complete("room:old");expect(m.shouldTry("room:old")).toBe(false);
});
it("limita falhas de escrita sem um ciclo infinito de busy/retry",()=>{
 const m=new BannerMigration();m.failed("room");expect(m.shouldTry("room")).toBe(true);m.failed("room");expect(m.shouldTry("room")).toBe(false);
 expect(m.shouldTry("room:new-source")).toBe(true);
});
