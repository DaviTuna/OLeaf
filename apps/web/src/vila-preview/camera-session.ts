export type CameraSnapshot = {
  stream: MediaStream | null;
  pending: boolean;
  error: string;
};
export class CameraSession {
  private state: CameraSnapshot = { stream: null, pending: false, error: "" };
  private generation = 0;
  private listeners = new Set<() => void>();
  constructor(
    private deps: {
      getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
      authorize?(): Promise<void>;
    },
  ) {}
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(next: Partial<CameraSnapshot>) {
    this.state = { ...this.state, ...next };
    this.listeners.forEach((l) => l());
  }
  stop = () => {
    this.generation++;
    this.state.stream?.getTracks().forEach((t) => {
      t.removeEventListener?.("ended", this.stop);
      t.stop();
    });
    this.update({ stream: null, pending: false, error: "" });
  };
  start = async (deviceId?: string) => {
    const generation = ++this.generation;
    this.update({ pending: true, error: "" });
    try {
      await this.deps.authorize?.();
      if (generation !== this.generation) return false;
      const stream = await this.deps.getUserMedia({
        audio: false,
        video: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 },
        },
      });
      if (generation !== this.generation) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      this.state.stream?.getTracks().forEach((t) => {
        t.removeEventListener?.("ended", this.stop);
        t.stop();
      });
      stream
        .getVideoTracks()
        .forEach((t) =>
          t.addEventListener?.("ended", this.stop, { once: true }),
        );
      this.update({ stream, pending: false });
      return true;
    } catch (e) {
      if (generation === this.generation)
        this.update({
          pending: false,
          error:
            e instanceof Error
              ? `Não foi possível ligar a câmera (${e.name}): ${e.message}`
              : "Não foi possível ligar a câmera.",
        });
      return false;
    }
  };
}
