import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {firstUseComplete,markFirstUseComplete,greeting,firstUseKey,loadLocalName,saveLocalName} from "./first-use";
import {HomeView} from "./HomeView";

describe("primeiro uso e Início",()=>{
  it("mantém o nome no perfil local sem servidor e reporta falha ao gravar",()=>{
    const data=new Map<string,string>(),storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v)}};
    expect(loadLocalName(storage)).toBe("Você");
    expect(saveLocalName(storage,"  Davi Tuna  ")).toBe(true);expect(loadLocalName(storage)).toBe("Davi Tuna");
    expect(saveLocalName(storage,"")).toBe(false);
    expect(saveLocalName({setItem:()=>{throw Error("disk")}},"Davi")).toBe(false);
  });
  it("só considera concluído um tour salvo explicitamente",()=>{
    expect(firstUseComplete({getItem:()=>null})).toBe(false);
    expect(firstUseComplete({getItem:()=>"{broken"})).toBe(false);
    expect(firstUseComplete({getItem:()=>JSON.stringify({version:1,complete:true})})).toBe(true);
    expect(firstUseComplete({getItem:()=>{throw Error("denied")}})).toBe(false);
  });
  it("registra só a conclusão sem tocar em perfil ou salas",()=>{
    const written=new Map<string,string>();
    expect(markFirstUseComplete({setItem:(k,v)=>{written.set(k,v)}})).toBe(true);
    expect([...written.keys()]).toEqual([firstUseKey]);
    expect(firstUseComplete({getItem:k=>written.get(k)??null})).toBe(true);
    expect(markFirstUseComplete({setItem:()=>{throw Error("full")}})).toBe(false);
  });
  it.each([[6,"Bom dia"],[14,"Boa tarde"],[22,"Boa noite"],[1,"Boa noite"]])("saudação local às %s", (h,label)=>{
    expect(greeting(Number(h))).toBe(label);
  });
  it("usa o nome real e não reserva uma faixa de conexões vazia",()=>{
    const html=renderToStaticMarkup(<HomeView name="Davi Tuna" hour={14} rooms={[]} busy={false} onRoom={()=>{}} onRooms={()=>{}} onCreate={()=>{}} onInvitation={async()=>{}} onTour={()=>{}}/>);
    expect(html).toContain("Davi Tuna");
    expect(html).toContain('data-connected="false"');
    expect(html).not.toContain("home-connections");
    expect(html).toContain("Cole um convite ou código");
  });
});
