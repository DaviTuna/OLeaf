import {expect,it,vi} from 'vitest';
import {sampleLocalVideo} from './local-video-sampling';
it('measures above60 without peers and releases every frame and only its clone',async()=>{
 const stop=vi.fn(),frame={close:vi.fn()},clone={stop} as unknown as MediaStreamTrack;
 const track={clone:()=>clone,stop:vi.fn()} as unknown as MediaStreamTrack;
 const reader=new ReadableStream({start(c){for(let n=0;n<120;n++)c.enqueue(frame);c.close();}}).getReader();
 const quality=vi.fn().mockReturnValueOnce({totalVideoFrames:0,droppedVideoFrames:0}).mockReturnValue({totalVideoFrames:110,droppedVideoFrames:5});
 const now=vi.fn().mockReturnValueOnce(0).mockReturnValue(1000);
 const result=await sampleLocalVideo(track,{getVideoPlaybackQuality:quality},undefined,{createReader:()=>reader,now,wait:async()=>{await new Promise(r=>setTimeout(r,0));}});
 expect(result).toMatchObject({capturedFps:120,displayedFps:105,sampleDurationMs:1000,method:'track-processor'});
 expect(frame.close).toHaveBeenCalledTimes(120);expect(stop).toHaveBeenCalledOnce();expect(track.stop).not.toHaveBeenCalled();
});
it('does not invent capture FPS when the processor is unavailable',async()=>{
 const stop=vi.fn();const track={clone:()=>({stop})} as unknown as MediaStreamTrack;
 const result=await sampleLocalVideo(track,undefined,undefined,{createReader:()=>{throw Error('unsupported');},now:()=>1000,wait:async()=>{}});
 expect(result.method).toBe('unavailable');expect(result.capturedFps).toBeUndefined();expect(stop).toHaveBeenCalledOnce();
});
it('cancels a blocked reader and releases its clone when the panel closes',async()=>{
 const stop=vi.fn(),stream=new ReadableStream<{close():void}>(),reader=stream.getReader(),cancel=vi.spyOn(reader,'cancel');
 const controller=new AbortController(),track={clone:()=>({stop})} as unknown as MediaStreamTrack;
 const task=sampleLocalVideo(track,undefined,controller.signal,{createReader:()=>reader,wait:async()=>{controller.abort();throw new DOMException('closed','AbortError');}});
 await expect(task).rejects.toThrow('closed');expect(cancel).toHaveBeenCalledOnce();expect(stop).toHaveBeenCalledOnce();
});
