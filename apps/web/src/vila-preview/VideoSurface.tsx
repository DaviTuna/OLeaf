import { useEffect, useLayoutEffect, useRef } from "react";
import { useStreamAudio } from "./stream-audio";
export function VideoSurface({
  stream,
  local,
  muted,
  volume,
  onSize,
  onFps,
}: {
  stream: MediaStream;
  local: boolean;
  muted: boolean;
  volume: number;
  onSize?: (size: string) => void;
  onFps?: (fps: number) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  useStreamAudio(stream, local || muted, volume);
  useLayoutEffect(()=>{
    const element=video.current;
    if(onSize && element)onSize(element.videoWidth && element.videoHeight ? `${element.videoWidth} × ${element.videoHeight}` : '');
  },[stream,onSize]);
  useEffect(() => {
    const element = video.current;
    if (!element || !onFps) return;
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
  }, [stream, onFps]);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.srcObject = stream;
    void element.play().catch(() => {});
    return () => {
      element.srcObject = null;
    };
  }, [stream]);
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
