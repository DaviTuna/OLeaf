import { startProcessAudio, type ProcessAudioSession } from "./process-audio";
import {
  defaultQuality,
  normalizeQuality,
  qualityConstraints,
  type Quality,
} from "./quality";
export type CaptureSource = {
  id: string;
  name: string;
  type: "screen" | "window";
  thumbnail: string;
};
export type AudioRoute = {
  mode: "none" | "all" | "include" | "exclude" | "window";
  apps: string[];
};
export type AudioApp = { name: string; label: string; playing: boolean };
export type CaptureAudio = AudioRoute;
export type CaptureDesktop = {
  authorizeCamera?(): Promise<void>;
  listSources(): Promise<CaptureSource[]>;
  selectSource(selection: {
    sourceId: string;
    audio: CaptureAudio;
  }): Promise<void>;
  clearSelection(): Promise<void>;
  listAudioApps(): Promise<AudioApp[]>;
  startAudio(
    route: AudioRoute,
  ): Promise<{ id: string; sampleRate: number; channels: number }>;
  commitAudio(id: string): Promise<void>;
  stopAudio(id: string): Promise<void>;
  onAudioChunk(
    listener: (packet: {
      id: string;
      sequence: number;
      samples: Uint8Array;
    }) => void,
  ): () => void;
  onAudioError(
    listener: (error: { id: string; message: string }) => void,
  ): () => void;
};
declare global {
  interface Window {
    vilaCapture?: CaptureDesktop;
  }
}
export type CaptureFailure = {
  stage: "source" | "video" | "audio";
  code: string;
  detail: string;
};
export type CaptureSnapshot = {
  stream: MediaStream | null;
  source: CaptureSource | null;
  pending: boolean;
  error: string;
  route: AudioRoute | null;
  quality?: Quality;
  failure?: CaptureFailure | null;
};

export class CaptureSession {
  private snapshot: CaptureSnapshot = {
    stream: null,
    source: null,
    pending: false,
    error: "",
    route: null,
  };
  private audio: ProcessAudioSession | null = null;
  private pendingCapture: { abort: AbortController; stream: MediaStream | null } | null = null;
  private generation = 0;
  private qualityRevision = 0;
  private qualityQueue: Promise<void> = Promise.resolve();
  private listeners = new Set<() => void>();
  private ended = (event: Event) => {
    const track = event.currentTarget as MediaStreamTrack;
    if (this.snapshot.stream?.getVideoTracks().includes(track)) this.stop();
    else if (this.pendingCapture?.stream?.getVideoTracks().includes(track))
      this.cancelPending();
  };
  constructor(
    private readonly dependencies: {
      desktop?: CaptureDesktop;
      getDisplayMedia(
        constraints: DisplayMediaStreamOptions,
      ): Promise<MediaStream>;
      startAudio?: (
        route: AudioRoute,
        onFailure: (message: string) => void,
      ) => Promise<ProcessAudioSession>;
    },
  ) {}
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(next: Partial<CaptureSnapshot>) {
    this.snapshot = { ...this.snapshot, ...next };
    this.listeners.forEach((listener) => listener());
  }
  private release(stream: MediaStream | null) {
    stream?.getTracks().forEach((track) => {
      track.removeEventListener("ended", this.ended);
      if (track.readyState !== "ended") track.stop();
    });
  }
  private releaseAudio() {
    const audio = this.audio;
    if (!audio) return;
    this.audio = null;
    this.snapshot.stream?.removeTrack(audio.track);
    audio.stop();
  }
  private clearSelection() {
    void this.dependencies.desktop?.clearSelection().catch(() => {});
  }
  private releasePending() {
    const pending = this.pendingCapture;
    this.pendingCapture = null;
    pending?.abort.abort();
    this.release(pending?.stream ?? null);
  }
  private acquireVideo(constraints: DisplayMediaStreamOptions, signal: AbortSignal): Promise<MediaStream> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error?: Error, stream?: MediaStream) => {
        if (settled) { if (stream) this.release(stream); return; }
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", cancelled);
        if (error) reject(error); else resolve(stream!);
      };
      const cancelled = () => finish(new DOMException("Captura cancelada.", "AbortError"));
      const timer = setTimeout(() => finish(new DOMException("A captura não respondeu no prazo esperado. Tente novamente.", "TimeoutError")), 10_000);
      signal.addEventListener("abort", cancelled, {once:true});
      if (signal.aborted) { cancelled(); return; }
      Promise.resolve().then(() => {
        if (settled || signal.aborted) throw new DOMException("Captura cancelada.", "AbortError");
        return this.dependencies.getDisplayMedia(constraints);
      })
        .then(stream => finish(undefined, stream), error => finish(error));
    });
  }
  cancelPending = () => {
    this.generation++;
    this.clearSelection();
    this.releasePending();
    this.update({ pending: false });
  };
  stop = () => {
    this.generation++;
    this.clearSelection();
    this.releasePending();
    this.releaseAudio();
    this.release(this.snapshot.stream);
    this.update({
      stream: null,
      source: null,
      pending: false,
      error: "",
      route: null,
      failure: null,
    });
  };
  setQuality = (quality: Quality) => {
    const value = normalizeQuality(quality),
      generation = this.generation,
      revision = ++this.qualityRevision;
    const change = this.qualityQueue
      .catch(() => {})
      .then(async () => {
        if (generation !== this.generation || revision !== this.qualityRevision)
          return;
        const previous = this.snapshot.quality;
        const {source, route, stream} = this.snapshot;
        const captureChanged = previous?.resolution !== value.resolution || previous?.fps !== value.fps;
        if (stream && source && route && captureChanged && this.dependencies.desktop) {
          // WGC display tracks can stop delivering frames after live constraints.
          // Prepare a new capture and retire the current one only after it succeeds.
          const restart = this.start(source, route, value);
          const restartGeneration = this.generation;
          const ok = await restart;
          if (!ok && restartGeneration === this.generation && revision === this.qualityRevision)
            throw new Error(this.snapshot.error || "Não foi possível atualizar a captura.");
          return;
        }
        const track = stream?.getVideoTracks()[0];
        if (track && captureChanged) await track.applyConstraints(qualityConstraints(value));
        if (generation === this.generation && revision === this.qualityRevision)
          this.update({ quality: value });
      });
    this.qualityQueue = change;
    return change;
  };
  start = async (
    source: CaptureSource,
    audio: CaptureAudio,
    quality: Quality = defaultQuality,
  ): Promise<boolean> => {
    if (source.type === "window" && audio.mode !== "none") audio = {mode:"window",apps:[]};
    const generation = ++this.generation;
    if (this.pendingCapture) {
      this.clearSelection();
      this.releasePending();
    }
    const attempt = { abort: new AbortController(), stream: null as MediaStream | null };
    this.pendingCapture = attempt;
    this.update({ pending: true, error: "", failure: null });
    let stage: CaptureFailure["stage"] = "source";
    let acquiredAudio: ProcessAudioSession | null = null;
    try {
      if (
        !this.dependencies.desktop &&
        (audio.mode === "include" || audio.mode === "exclude" || audio.mode === "window")
      )
        throw new Error(
          "Os filtros de áudio estão disponíveis na janela desktop da Vila.",
        );
      await this.dependencies.desktop?.selectSource({
        sourceId: source.id,
        audio,
      });
      if (generation !== this.generation) return false;
      stage = "video";
      if (source.type !== "window" && audio.mode === "window") throw new Error("Selecione uma janela para capturar seu áudio.");
      const stream = await this.acquireVideo({
        video: qualityConstraints(quality),
        audio:
          !this.dependencies.desktop && audio.mode === "all"
            ? ({ restrictOwnAudio: true } as MediaTrackConstraints)
            : false,
      }, attempt.abort.signal);
      if (generation !== this.generation) {
        this.release(stream);
        return false;
      }
      if (
        !stream.getVideoTracks().length ||
        stream.getVideoTracks().some((track) => track.readyState === "ended")
      ) {
        this.release(stream);
        throw new Error(
          "A fonte não forneceu imagem. Escolha outra janela ou monitor.",
        );
      }
      attempt.stream = stream;
      stream
        .getVideoTracks()
        .forEach((track) =>
          track.addEventListener("ended", this.ended, { once: true }),
        );
      if (this.dependencies.desktop && audio.mode !== "none") {
        stage = "audio";
        let audioFailure: string | undefined;
        const onFailure = (message: string) => {
          if (acquiredAudio && this.audio === acquiredAudio && this.snapshot.stream === stream) {
            this.releaseAudio();
            this.update({
              error: `O áudio da transmissão foi interrompido: ${message}`,
              failure: {
                stage: "audio",
                code: "AUDIO_STOPPED",
                detail: message,
              },
            });
          } else audioFailure = message;
        };
        acquiredAudio = await (this.dependencies.startAudio
          ? this.dependencies.startAudio(audio, onFailure)
          : startProcessAudio(this.dependencies.desktop, audio, onFailure, attempt.abort.signal));
        if (generation !== this.generation) {
          acquiredAudio.stop();
          return false;
        }
        if (audioFailure !== undefined) throw new Error(audioFailure);
        if (acquiredAudio.commit) await acquiredAudio.commit();
        if (generation !== this.generation) {
          acquiredAudio.stop();
          return false;
        }
        if (audioFailure !== undefined) throw new Error(audioFailure);
      }
      if (stream.getVideoTracks().some((track) => track.readyState === "ended")) {
        stage = "video";
        throw new Error("A janela selecionada encerrou o compartilhamento.");
      }
      if (acquiredAudio) stream.addTrack(acquiredAudio.track);
      this.releaseAudio();
      this.release(this.snapshot.stream);
      this.audio = acquiredAudio;
      this.pendingCapture = null;
      this.update({
        stream,
        source,
        pending: false,
        error: "",
        quality: normalizeQuality(quality),
        route: { mode: audio.mode, apps: [...audio.apps] },
      });
      return true;
    } catch (error) {
      acquiredAudio?.stop();
      if (generation === this.generation) {
        this.clearSelection();
        this.releasePending();
        const message =
          error instanceof Error
            ? error.message
            : "Não foi possível capturar esta fonte.";
        const code = error instanceof Error ? error.name : "Error";
        const prefix =
          stage === "source"
            ? "Não foi possível preparar a fonte"
            : stage === "video"
              ? "Não foi possível capturar a imagem da tela"
              : "Não foi possível iniciar o áudio da transmissão";
        this.update({
          pending: false,
          error: `${prefix} (${code}): ${message}`,
          failure: { stage, code, detail: message },
        });
      }
      return false;
    }
  };
}
