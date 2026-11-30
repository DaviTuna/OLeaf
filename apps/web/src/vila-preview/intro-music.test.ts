import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {startIntroMusic} from "./intro-music";
class Visibility extends EventTarget {hidden=false;}
function fixture(enabled=true,initial=0,hidden=false){
  const source={buffer:null as AudioBuffer|null,onended:null as (()=>void)|null,start:vi.fn(),stop:vi.fn(),connect:vi.fn(),disconnect:vi.fn()};
  const gain={gain:{value:1},connect:vi.fn(),disconnect:vi.fn()};
  const context={currentTime:1,baseLatency:.01,outputLatency:.03,destination:{},resume:vi.fn(async()=>{}),close:vi.fn(async()=>{}),decodeAudioData:vi.fn(async()=>({duration:7.4}) as AudioBuffer),createBufferSource:vi.fn(()=>source),createGain:vi.fn(()=>gain)};
  const visibility=new Visibility();visibility.hidden=hidden;let elapsed=initial;
  const load=vi.fn(async(_url:string,_signal:AbortSignal)=>new ArrayBuffer(8));
  const createContext=vi.fn(()=>context as unknown as AudioContext);
  const stop=startIntroMusic({enabled,elapsedSeconds:()=>elapsed,visibility,createContext,load});
  return{source,gain,context,visibility,load,createContext,stop,elapsed:(n:number)=>{elapsed=n;}};
}
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
beforeEach(()=>vi.useFakeTimers());afterEach(()=>vi.useRealTimers());
describe("vinheta com relógio de áudio",()=>{
  it('native minimization stops music while Chromium reports a visible document',async()=>{
    let notify!:(visible:boolean)=>void;const unsubscribe=vi.fn();
    const f=fixture(false);
    const stop=startIntroMusic({enabled:true,elapsedSeconds:()=>0,visibility:f.visibility,createContext:f.createContext,load:f.load,
      subscribeVisibility:listener=>{notify=listener;return unsubscribe;}});
    await flush();notify(false);notify(true);stop();
    expect(f.visibility.hidden).toBe(false);expect(f.source.stop).toHaveBeenCalledOnce();
    expect(f.context.close).toHaveBeenCalledOnce();expect(unsubscribe).toHaveBeenCalledOnce();
  });
  it.each([[false,0,false],[true,7.4,false],[true,0,true]])("não cria recursos quando desligada, terminada ou oculta (%s/%s/%s)",async(enabled,elapsed,hidden)=>{
    const f=fixture(enabled,elapsed,hidden);await flush();expect(f.createContext).not.toHaveBeenCalled();expect(f.load).not.toHaveBeenCalled();
  });
  it("decodifica arquivo local e agenda o conteúdo compensando a latência da saída",async()=>{
    const f=fixture(true,.18);await flush();
    expect(f.load.mock.calls[0]![0]).toMatch(/oleaf\/sounds\/07-welcome-oleaf\.mp3$/);
    expect(f.source.start).toHaveBeenCalledWith(1,.22);expect(f.gain.gain.value).toBe(.72);f.stop();
  });
  it("lê novamente a animação depois da decodificação",async()=>{
    const f=fixture();f.elapsed(.4);await flush();expect(f.source.start.mock.calls[0]?.[0]).toBe(1);expect(f.source.start.mock.calls[0]?.[1]).toBeCloseTo(.44);f.stop();
  });
  it("carga tardia não invade o tutorial",async()=>{
    const f=fixture();f.elapsed(8);await flush();expect(f.source.start).not.toHaveBeenCalled();expect(f.context.close).toHaveBeenCalledTimes(1);
  });
  it("skip cancela carregamento e não inicia uma promessa antiga",async()=>{
    const f=fixture();const signal=f.load.mock.calls[0]![1];f.stop();await flush();
    expect(signal.aborted).toBe(true);expect(f.source.start).not.toHaveBeenCalled();expect(f.context.close).toHaveBeenCalledTimes(1);expect(vi.getTimerCount()).toBe(0);
  });
  it("desmonte durante decode libera tudo e não cria nós tardios",async()=>{
    const f=fixture();let resolve!:(b:AudioBuffer)=>void;f.context.decodeAudioData.mockImplementation(()=>new Promise(r=>{resolve=r;}));
    await flush();f.stop();resolve({duration:7.4} as AudioBuffer);await flush();expect(f.context.createBufferSource).not.toHaveBeenCalled();expect(f.context.close).toHaveBeenCalledTimes(1);
  });
  it("parar em reprodução desconecta nós e libera buffer",async()=>{
    const f=fixture();await flush();f.stop();f.stop();
    expect(f.source.buffer).toBe(null);expect(f.source.stop).toHaveBeenCalledTimes(1);expect(f.source.disconnect).toHaveBeenCalledTimes(1);
    expect(f.gain.disconnect).toHaveBeenCalledTimes(1);expect(f.source.onended).toBe(null);expect(vi.getTimerCount()).toBe(0);
  });
  it.each(["decodeAudioData","resume"] as const)("falha em %s não retém contexto",async(kind)=>{
    const f=fixture();f.context[kind].mockRejectedValueOnce(Error(kind));await flush();expect(f.context.close).toHaveBeenCalledTimes(1);expect(vi.getTimerCount()).toBe(0);
  });
  it("falha de carregamento não quebra o tutorial",async()=>{
    const f=fixture(false);startIntroMusic({enabled:true,elapsedSeconds:()=>0,visibility:f.visibility,createContext:f.createContext,load:async()=>{throw Error("load");}});
    await flush();expect(f.context.close).toHaveBeenCalledTimes(1);expect(vi.getTimerCount()).toBe(0);
  });
  it("ocultar interrompe e não reinicia sozinho",async()=>{
    const f=fixture();await flush();f.visibility.hidden=true;f.visibility.dispatchEvent(new Event("visibilitychange"));
    f.visibility.hidden=false;f.visibility.dispatchEvent(new Event("visibilitychange"));await flush();expect(f.source.stop).toHaveBeenCalledTimes(1);expect(f.context.close).toHaveBeenCalledTimes(1);
  });
  it("ended e o limite de 7,4 s liberam contexto",async()=>{
    const f=fixture();await flush();f.source.onended?.();expect(f.context.close).toHaveBeenCalledTimes(1);
    const replay=fixture(true,1);await flush();await vi.advanceTimersByTimeAsync(6400);expect(replay.context.close).toHaveBeenCalledTimes(1);expect(vi.getTimerCount()).toBe(0);
  });
  it("replay usa outro contexto após fechar o anterior",async()=>{
    const first=fixture();await flush();first.stop();const replay=fixture();await flush();expect(first.context.close).toHaveBeenCalledTimes(1);expect(replay.source.start).toHaveBeenCalledTimes(1);replay.stop();
  });
});
