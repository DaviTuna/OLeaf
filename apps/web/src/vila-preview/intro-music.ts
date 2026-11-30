export const INTRO_DURATION_SECONDS=7.4;
type Visibility=Pick<Document,"hidden"|"addEventListener"|"removeEventListener">;
type Loader=(url:string,signal:AbortSignal)=>Promise<ArrayBuffer>;
const loadClip:Loader=async(url,signal)=>{
  const response=await fetch(url,{signal});
  if(!response.ok)throw Error("Opening audio unavailable");
  return response.arrayBuffer();
};

/** Decode one local clip. Schedule against the visual clock and release on exit. */
export function startIntroMusic({enabled,elapsedSeconds,createContext=()=>new AudioContext({latencyHint:"interactive"}),load=loadClip,visibility=document,
  subscribeVisibility=typeof window==='undefined'?undefined:window.vilaWindow?.onVisibilityChanged}:{
  enabled:boolean;elapsedSeconds():number;createContext?():AudioContext;load?:Loader;visibility?:Visibility;
  subscribeVisibility?(listener:(visible:boolean)=>void):()=>void;
}):()=>void {
  const elapsed=elapsedSeconds();
  if(!enabled||visibility.hidden||!Number.isFinite(elapsed)||elapsed>=INTRO_DURATION_SECONDS)return ()=>{};
  let context:AudioContext;
  try{context=createContext();}catch{return ()=>{};}
  const request=new AbortController();
  let stopped=false,source:AudioBufferSourceNode|null=null,gain:GainNode|null=null;
  let unsubscribeNative=()=>{};
  const stop=()=>{
    if(stopped)return;stopped=true;clearTimeout(deadline);request.abort();
    visibility.removeEventListener("visibilitychange",hidden);
    unsubscribeNative();
    if(source){
      source.onended=null;
      try{source.stop();}catch{/* A source can be disposed before start. */}
      try{source.disconnect();source.buffer=null;}catch{/* Context may already be closed. */}
    }
    try{gain?.disconnect();}catch{/* Closing must not block the tutorial. */}
    try{void context.close().catch(()=>{});}catch{/* Already released. */}
  };
  const hidden=()=>{if(visibility.hidden)stop();};
  const deadline=setTimeout(stop,Math.max(0,(INTRO_DURATION_SECONDS-Math.max(0,elapsed))*1000));
  visibility.addEventListener("visibilitychange",hidden);
  unsubscribeNative=subscribeVisibility?.(visible=>{if(!visible)stop();})??(()=>{});
  if(stopped)unsubscribeNative();
  void(async()=>{
    const bytes=await load(import.meta.env.BASE_URL+"oleaf/sounds/07-welcome-oleaf.mp3",request.signal);
    if(stopped)return;
    const buffer=await context.decodeAudioData(bytes);
    if(stopped)return;
    await context.resume();
    if(stopped)return;
    const at=elapsedSeconds();
    const safe=(n:number)=>Number.isFinite(n)&&n>0?n:0;
    // The rendering clock is ahead of device output. Offset the clip by that
    // estimate so its four attacks reach the output alongside the four symbols.
    const latency=Math.min(.5,safe(context.baseLatency)+safe(context.outputLatency));
    const offset=Math.max(0,at)+latency;
    if(!Number.isFinite(at)||offset>=Math.min(buffer.duration,INTRO_DURATION_SECONDS)){stop();return;}
    source=context.createBufferSource();source.buffer=buffer;
    gain=context.createGain();gain.gain.value=.72;
    source.connect(gain);gain.connect(context.destination);
    source.onended=stop;
    source.start(context.currentTime,offset);
  })().catch(stop);
  return stop;
}
