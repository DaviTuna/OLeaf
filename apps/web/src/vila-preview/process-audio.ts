import type { AudioRoute, CaptureDesktop } from "./capture-session";
export type ProcessAudioSession = { track: MediaStreamTrack; stop(): void; commit?(): Promise<void> };

export async function startProcessAudio(
  desktop: CaptureDesktop,
  route: AudioRoute,
  onFailure: (message: string) => void,
  signal: AbortSignal,
): Promise<ProcessAudioSession> {
  signal.throwIfAborted();
  const context = new AudioContext({ sampleRate: 48000, latencyHint: "interactive" });
  let node: AudioWorkletNode | undefined, destination: MediaStreamAudioDestinationNode | undefined;
  let id = "", stopped = false, initialized = false, inFlight = 0;
  let earlyError: { id: string; message: string } | undefined;
  let removeChunks = () => {}, removeErrors = () => {};
  let rejectAbort!: (reason: unknown) => void;
  const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
  const abort = () => {
    stop();
    rejectAbort(signal.reason);
  };
  const stopNative = () => {
    if (id) void desktop.stopAudio(id).catch(() => {});
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    signal.removeEventListener("abort", abort);
    removeChunks(); removeErrors();
    node?.disconnect(); destination?.stream.getTracks().forEach(track => track.stop());
    void context.close().catch(() => {});
    stopNative();
  };
  try {
    const module = context.audioWorklet.addModule(new URL("./pcm-player.worklet.js?no-inline", import.meta.url).href);
    signal.addEventListener("abort", abort, { once: true });
    await Promise.race([module, aborted]);
    signal.throwIfAborted();
    node = new AudioWorkletNode(context, "vila-pcm-player", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    destination = context.createMediaStreamDestination(); node.connect(destination);
    const track = destination.stream.getAudioTracks()[0];
    if (!track) throw new Error("A captura não forneceu uma faixa de áudio.");
    node.port.onmessage = event => { if (event.data?.consumed) inFlight = Math.max(0, inFlight - 1); };
    removeChunks = desktop.onAudioChunk(packet => {
      if (stopped || packet.id !== id || inFlight >= 4 || !node) return;
      const bytes = new Uint8Array(packet.samples);
      if (bytes.byteLength % 8 !== 0) return;
      inFlight++; node.port.postMessage({ samples: bytes.buffer }, [bytes.buffer]);
    });
    removeErrors = desktop.onAudioError(error => {
      if (!id) { earlyError = error; return; }
      if (error.id === id && !stopped) { stop(); if (initialized) onFailure(error.message); }
    });
    await Promise.race([context.resume(), aborted]);
    signal.throwIfAborted();
    const result = await desktop.startAudio(route);
    id = result.id;
    if (signal.aborted) {
      stopNative();
      signal.throwIfAborted();
    }
    if (earlyError?.id === id) throw new Error(earlyError.message);
    if (result.sampleRate !== 48000 || result.channels !== 2) throw new Error("Formato de áudio incompatível.");
    initialized = true;
    return {
      track,
      stop,
      async commit() {
        signal.throwIfAborted();
        if (stopped) throw new Error("A captura de áudio foi interrompida.");
        await desktop.commitAudio(id);
      },
    };
  } catch (error) { stop(); throw error; }
}
