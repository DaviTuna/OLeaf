import { useEffect, useRef } from "react";

// Only this graph plays audio; video/audio elements stay muted. This permits
// actual gain above unity without a second audible element or cloned tracks.
export function connectStreamAudio(
  context: AudioContext,
  stream: MediaStream,
  createStream = (tracks: MediaStreamTrack[]) => new MediaStream(tracks),
) {
  const gain = context.createGain();
  let source: MediaStreamAudioSourceNode | null = null;
  let current: MediaStreamTrack[] = [];
  gain.gain.value = 0;
  gain.connect(context.destination);
  const sync = () => {
    const tracks = stream.getAudioTracks();
    if (
      tracks.length === current.length &&
      tracks.every((t, i) => t === current[i])
    )
      return;
    source?.disconnect();
    source = null;
    current = tracks;
    if (tracks.length) {
      source = context.createMediaStreamSource(createStream(tracks));
      source.connect(gain);
    }
  };
  stream.addEventListener("addtrack", sync);
  stream.addEventListener("removetrack", sync);
  sync();
  return {
    setLevel(volume: number, muted: boolean) {
      gain.gain.value =
        muted || !Number.isFinite(volume)
          ? 0
          : Math.max(0, Math.min(200, volume)) / 100;
    },
    close() {
      stream.removeEventListener("addtrack", sync);
      stream.removeEventListener("removetrack", sync);
      source?.disconnect();
      gain.disconnect();
    },
  };
}
let sharedContext: AudioContext | null = null;
let users = 0;
export function useStreamAudio(
  stream: MediaStream,
  muted: boolean,
  volume: number,
) {
  const route = useRef<ReturnType<typeof connectStreamAudio> | null>(null);
  const level = useRef({ muted, volume });
  level.current = { muted, volume };
  useEffect(() => {
    if (muted || volume <= 0) return;
    const context = (sharedContext ??= new AudioContext({
      latencyHint: "interactive",
    }));
    users++;
    const output = connectStreamAudio(context, stream);
    route.current = output;
    output.setLevel(level.current.volume, level.current.muted);
    const resume = () => {
      if (context.state === "suspended") void context.resume().catch(() => {});
    };
    resume();
    window.addEventListener("pointerdown", resume);
    window.addEventListener("keydown", resume);
    return () => {
      output.close();
      route.current = null;
      window.removeEventListener("pointerdown", resume);
      window.removeEventListener("keydown", resume);
      if (--users === 0) {
        sharedContext = null;
        void context.close().catch(() => {});
      }
    };
  }, [stream, muted, volume > 0]);
  useEffect(() => route.current?.setLevel(volume, muted), [volume, muted]);
}
