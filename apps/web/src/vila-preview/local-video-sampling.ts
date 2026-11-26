export type LocalVideoSample={capturedFps?:number;displayedFps?:number;sampleDurationMs:number;method:'track-processor'|'unavailable'};
type Frame={close():void};
type Dependencies={createReader(track:MediaStreamTrack):ReadableStreamDefaultReader<Frame>;now():number;wait(ms:number,signal?:AbortSignal):Promise<void>};
function wait(ms:number,signal?:AbortSignal):Promise<void>{
 return new Promise((resolve,reject)=>{
  const abort=()=>{clearTimeout(timer);reject(new DOMException('Diagnostic closed','AbortError'));};
  const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},ms);
  if(signal?.aborted){abort();return;}signal?.addEventListener('abort',abort,{once:true});
 });
}
function createReader(track:MediaStreamTrack){
 const Processor=Reflect.get(globalThis,'MediaStreamTrackProcessor') as (new(input:{track:MediaStreamTrack})=>{readable:ReadableStream<Frame>})|undefined;
 if(!Processor)throw Error('Track processor unavailable');
 return new Processor({track}).readable.getReader();
}
// On demand only. Observe a clone, close every frame immediately, and never stop
// the published track or store pixels. This measures delivered capture frames.
export async function sampleLocalVideo(track:MediaStreamTrack|undefined,player:Pick<HTMLVideoElement,'getVideoPlaybackQuality'>|undefined,signal?:AbortSignal,dependencies:Partial<Dependencies>={}):Promise<LocalVideoSample>{
 if(signal?.aborted)throw new DOMException('Diagnostic closed','AbortError');
 const deps={createReader,now:()=>performance.now(),wait,...dependencies};
 let clone:MediaStreamTrack|undefined,reader:ReadableStreamDefaultReader<Frame>|undefined,frames=0,failed=false,reading=true;
 let cancelTask:Promise<unknown>|undefined;
 const cancel=()=>cancelTask??=(reader?.cancel().catch(()=>{})??Promise.resolve());
 let loop=Promise.resolve();
 try{
  try{if(track){clone=track.clone();reader=deps.createReader(clone);}}catch{failed=true;}
  if(reader){const frameReader=reader;loop=(async()=>{
   while(reading){const {value,done}=await frameReader.read();if(done)break;if(value){frames++;value.close();}}
  })().catch(()=>{failed=true;});}
  signal?.addEventListener('abort',cancel,{once:true});
  const initial=player?.getVideoPlaybackQuality(),start=deps.now();
  await deps.wait(1000,signal);
  const elapsed=deps.now()-start,next=player?.getVideoPlaybackQuality();
  return {capturedFps:reader&&!failed&&elapsed>0?frames*1000/elapsed:undefined,
   displayedFps:initial&&next&&elapsed>0?Math.max(0,next.totalVideoFrames-next.droppedVideoFrames-initial.totalVideoFrames+initial.droppedVideoFrames)*1000/elapsed:undefined,
   sampleDurationMs:Math.max(0,elapsed),method:reader&&!failed?'track-processor':'unavailable'};
 }finally{
  reading=false;signal?.removeEventListener('abort',cancel);await cancel();await loop;reader?.releaseLock();clone?.stop();
 }
}
