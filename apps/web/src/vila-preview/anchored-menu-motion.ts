// Browser-driven grow/return animation. No frame loop or per-frame layout reads.
export class AnchoredMenuMotion {
  private active: Animation | null = null;
  private generation = 0;
  private disposed = false;
  constructor(private node: HTMLElement, private opener: HTMLElement, private enabled: boolean) {}
  private collapsed() {
    const target = this.node.getBoundingClientRect(), origin = this.opener.getBoundingClientRect();
    return {opacity: 0, transform: target.width && target.height
      ? `translate(${origin.left-target.left}px, ${origin.top-target.top}px) scale(${origin.width/target.width}, ${origin.height/target.height})`
      : 'translateY(5px) scale(.98)'};
  }
  open() {
    if (!this.enabled || this.disposed) return;
    void this.play([this.collapsed(), {opacity: 1, transform: 'none'}], 230, false);
  }
  close(): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    if (!this.enabled) {this.active?.cancel();return Promise.resolve(true);}
    // Read the current animated frame before cancelling it, including rapid Escape.
    const current = getComputedStyle(this.node);
    const from = {opacity: current.opacity, transform: current.transform};
    this.active?.cancel();this.active = null;
    return this.play([from, this.collapsed()], 150, true);
  }
  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) this.active?.finish();
  }
  destroy() {this.disposed = true;this.generation++;this.active?.cancel();this.active = null;}
  private async play(frames: Keyframe[], duration: number, closing: boolean) {
    const generation = ++this.generation;
    this.active?.cancel();
    const animation = this.node.animate(frames, {duration, easing: closing ? 'cubic-bezier(.4,0,1,1)' : 'cubic-bezier(.16,1,.3,1)', fill: 'both'});
    this.active = animation;
    try {await animation.finished;} catch {return false;}
    if (this.disposed || generation !== this.generation) return false;
    if (!closing) {animation.cancel();this.active = null;}
    return true;
  }
}
