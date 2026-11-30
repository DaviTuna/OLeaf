import { useEffect, useLayoutEffect, useRef } from "react";
import { useStreamAudio } from "./stream-audio";
import {containedVideoRect} from "./video-geometry";
export function VideoSurface({
  stream,
  local,
  muted,
  volume,
  onSize,
  onFps,
  visible = true,
}: {
  stream: MediaStream;
  local: boolean;
  muted: boolean;
  volume: number;
  onSize?: (size: string) => void;
  onFps?: (fps: number) => void;
  visible?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  useLayoutEffect(()=>{
    const element=video.current,tile=element?.closest<HTMLElement>(".o-video-tile"),stage=tile?.closest<HTMLElement>(".o-stage");
    if(!element||!tile)return;
    const measure=()=>{
      const rect=containedVideoRect(element.clientWidth,element.clientHeight,element.videoWidth,element.videoHeight);
      tile.style.setProperty("--video-inset-x",rect.x+"px");
      tile.style.setProperty("--video-inset-y",rect.y+"px");
      if(stage&&tile.classList.contains("chosen")&&!stage.querySelector(".o-videos.grid")){
        // Offset geometry ignores the temporary FLIP transforms used on tiles.
        // Measuring animated bounding boxes would freeze an intermediate offset.
        let top=0,node:HTMLElement|null=element;
        while(node&&node!==stage){
          const parent=node.offsetParent as HTMLElement|null;
          top+=node.offsetTop+(parent&&parent!==stage?parent.clientTop:0);
          node=parent;
        }
        stage.style.setProperty("--focused-video-inset-bottom",Math.max(0,stage.clientHeight-top-rect.y-rect.height)+"px");
      }else if(stage?.querySelector(".o-videos.grid"))stage.style.setProperty("--focused-video-inset-bottom","0px");
    };
    const observer=new ResizeObserver(measure);observer.observe(element);
    const selection=new MutationObserver(measure);selection.observe(tile,{attributes:true,attributeFilter:["class"]});
    if(tile.parentElement)selection.observe(tile.parentElement,{attributes:true,attributeFilter:["class"]});
    element.addEventListener("resize",measure);element.addEventListener("loadedmetadata",measure);measure();
    return()=>{observer.disconnect();selection.disconnect();element.removeEventListener("resize",measure);element.removeEventListener("loadedmetadata",measure);};
  },[]);
  useStreamAudio(stream, local || muted, volume);
  useLayoutEffect(()=>{
    const element=video.current;
    if(onSize && element)onSize(element.videoWidth && element.videoHeight ? `${element.videoWidth} × ${element.videoHeight}` : '');
  },[stream,onSize]);
  useEffect(() => {
    const element = video.current;
    if (!element || !onFps || !visible) return;
    let previous = element.getVideoPlaybackQuality(),
      time = performance.now();
    const timer = setInterval(() => {
      const next = element.getVideoPlaybackQuality(),
        now = performance.now();
      const frames =
        next.totalVideoFrames -
        next.droppedVideoFrames -
        previous.totalVideoFrames +
        previous.droppedVideoFrames;
      onFps(Math.max(0, Math.round((frames * 1000) / (now - time))));
      previous = next;
      time = now;
    }, 1000);
    return () => clearInterval(timer);
  }, [stream, onFps,visible]);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.srcObject = stream;
    return () => {
      element.srcObject = null;
    };
  }, [stream]);
  useEffect(()=>{
    const element=video.current;if(!element)return;
    if(visible)void element.play().catch(()=>{});else element.pause();
  },[stream,visible]);
  useEffect(() => {
    if (video.current) {
      video.current.muted = true;
    }
  }, [local, muted, volume]);
  return (
    <video
      ref={video}
      autoPlay
      playsInline
      muted
      aria-label={
        local ? "Sua prévia sem retorno de áudio" : "Transmissão recebida"
      }
      onLoadedMetadata={(e) =>
        onSize?.(
          `${e.currentTarget.videoWidth} × ${e.currentTarget.videoHeight}`,
        )
      }
      onResize={(e) =>
        onSize?.(
          `${e.currentTarget.videoWidth} × ${e.currentTarget.videoHeight}`,
        )
      }
    />
  );
}
