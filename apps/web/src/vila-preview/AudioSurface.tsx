import { useEffect, useRef } from "react";
import { useStreamAudio } from "./stream-audio";
export function attachAudioSurface(
  element: HTMLAudioElement,
  source: MediaStream,
  createStream = (tracks: MediaStreamTrack[]) => new MediaStream(tracks),
) {
  const audio = createStream(source.getAudioTracks());
  element.srcObject = audio;
  void element.play().catch(() => {});
  const sync = () => {
    const tracks = source.getAudioTracks();
    for (const track of audio.getTracks())
      if (!tracks.includes(track)) audio.removeTrack(track);
    for (const track of tracks)
      if (!audio.getTracks().includes(track)) audio.addTrack(track);
    if (tracks.length) void element.play().catch(() => {});
  };
  source.addEventListener?.("addtrack", sync);
  source.addEventListener?.("removetrack", sync);
  return () => {
    source.removeEventListener?.("addtrack", sync);
    source.removeEventListener?.("removetrack", sync);
    if (element.srcObject === audio) element.srcObject = null;
  };
}
export function AudioSurface({
  stream,
  volume,
  muted = false,
}: {
  stream: MediaStream;
  volume: number;
  muted?: boolean;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  useStreamAudio(stream, muted, volume);
  useEffect(() => {
    if (audio.current) {
      audio.current.muted = true;
    }
  }, [muted, volume]);
  useEffect(() => {
    if (audio.current) return attachAudioSurface(audio.current, stream);
  }, [stream]);
  return (
    <audio
      ref={audio}
      autoPlay
      muted
      aria-label="Áudio recebido de outra sala"
      hidden
    />
  );
}
