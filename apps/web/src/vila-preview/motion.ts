// Grow, timings and delayed content reveal adapted from Vila / BV Task Assist (MIT).
// Browser-driven keyframes only: no requestAnimationFrame loop or per-frame layout reads.
type Nodes = {
  panel: HTMLElement;
  backdrop: HTMLElement;
  content: HTMLElement;
};
type Batch = {
  animations: Animation[];
  panel: Animation;
  backdrop: Animation;
  start: number;
  end: number;
  duration: number;
  closing: boolean;
  backdropStart: number;
  backdropEnd: number;
  backdropDuration: number;
};
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const ease = (t: number, closing: boolean) =>
  closing ? t ** 3 : 1 - (1 - t) ** 5;
const validRect = (rect: DOMRect | null) =>
  rect && rect.width > 4 && rect.height > 4 ? rect : null;
const progress = (animation: Animation, duration: number) =>
  clamp(Number(animation.currentTime ?? 0) / duration);

export class ModalMotion {
  private batch: Batch | null = null;
  private target: DOMRect | null = null;
  private origin: DOMRect | null;
  private generation = 0;
  private disposed = false;
  private closing: Promise<boolean> | null = null;

  constructor(
    private readonly nodes: Nodes,
    origin: DOMRect | null,
    private enabled: boolean,
  ) {
    this.origin = validRect(origin);
  }
  open() {
    if (this.disposed || !this.enabled) return;
    this.target = this.nodes.panel.getBoundingClientRect();
    void this.play(false, 0, 0);
  }
  close(origin?: DOMRect | null, onClosing?: () => void): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    if (this.closing) return this.closing;
    // Native cancellation happens before the first exit frame, including reduced motion.
    onClosing?.();
    if (!this.enabled) return (this.closing = Promise.resolve(true));
    const batch = this.batch;
    const start = batch
      ? batch.start +
        (batch.end - batch.start) *
          ease(progress(batch.panel, batch.duration), batch.closing)
      : 1;
    const backdropStart = batch
      ? batch.backdropStart +
        (batch.backdropEnd - batch.backdropStart) *
          progress(batch.backdrop, batch.backdropDuration)
      : 1;
    // While entry is running, keep its geometry to avoid a jump on rapid Escape.
    if (!batch) {
      this.target = this.nodes.panel.getBoundingClientRect();
      if (origin !== undefined) this.origin = validRect(origin);
    }
    return (this.closing = this.play(true, start, backdropStart));
  }
  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) this.finish();
  }
  finish() {
    this.batch?.animations.forEach((animation) => animation.finish());
  }
  destroy() {
    this.disposed = true;
    this.generation++;
    this.batch?.animations.forEach((animation) => animation.cancel());
    this.batch = null;
  }
  private async play(
    closing: boolean,
    start: number,
    backdropStart: number,
  ): Promise<boolean> {
    const generation = ++this.generation;
    this.batch?.animations.forEach((animation) => animation.cancel());
    const target = this.target!;
    const from = target.width > 0 && target.height > 0 ? this.origin : null;
    const end = closing ? 0 : 1;
    const duration =
      (from ? (closing ? 180 : 240) : closing ? 150 : 220) *
      (closing ? Math.max(0.25, start) : 1);
    // 65 samples preserve Vila's quintOut/cubicIn curves without a JS frame loop.
    const values = Array.from({ length: 65 }, (_, index) => {
      const offset = index / 64;
      const k = start + (end - start) * ease(offset, closing),
        u = 1 - k;
      return { offset, k, u };
    });
    const panel = this.nodes.panel.animate(
      values.map(({ offset, k, u }) => ({
        offset,
        transformOrigin: from ? "0 0" : "50% 50%",
        transform: from
          ? `translate(${(from.left - target.left) * u}px, ${(from.top - target.top) * u}px) scale(${from.width / target.width + (1 - from.width / target.width) * k}, ${from.height / target.height + (1 - from.height / target.height) * k})`
          : `translateY(${10 * u}px) scale(${0.98 + 0.02 * k})`,
        opacity: from ? Math.min(1, 0.25 + k * 1.4) : k,
      })),
      { duration, easing: "linear", fill: "both" },
    );
    const content = this.nodes.content.animate(
      values.map(({ offset, k }) => ({
        offset,
        opacity: from ? Math.max(0, (k - 0.5) / 0.5) : k,
      })),
      { duration, easing: "linear", fill: "both" },
    );
    const backdropDuration = closing ? 140 : 180,
      backdropEnd = closing ? 0 : 1;
    const backdrop = this.nodes.backdrop.animate(
      [{ opacity: backdropStart }, { opacity: backdropEnd }],
      { duration: backdropDuration, easing: "linear", fill: "both" },
    );
    const batch: Batch = {
      animations: [panel, content, backdrop],
      panel,
      backdrop,
      start,
      end,
      duration,
      closing,
      backdropStart,
      backdropEnd,
      backdropDuration,
    };
    this.batch = batch;
    try {
      await Promise.all(
        batch.animations.map((animation) => animation.finished),
      );
    } catch {
      return false;
    }
    if (this.disposed || generation !== this.generation) return false;
    if (!closing) {
      // Release fill effects and let CSS own the settled panel again.
      batch.animations.forEach((animation) => animation.cancel());
      this.batch = null;
    }
    return true;
  }
}
