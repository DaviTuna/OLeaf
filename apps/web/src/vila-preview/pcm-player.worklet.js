export class PcmQueue {
  constructor(outputRate = 48000, capacity = 9600, prebuffer = 960) {
    this.samples = new Float32Array(capacity * 2); this.capacity = capacity;
    this.readFrame = 0; this.writeFrame = 0; this.step = 48000 / outputRate;
    this.prebuffer = prebuffer; this.started = false;
  }
  get bufferedFrames() { return this.writeFrame - this.readFrame; }
  push(samples) {
    for (let frame = 0; frame < Math.floor(samples.length / 2); frame++) {
      const offset = this.writeFrame % this.capacity * 2;
      this.samples[offset] = Number.isFinite(samples[frame * 2]) ? samples[frame * 2] : 0;
      this.samples[offset + 1] = Number.isFinite(samples[frame * 2 + 1]) ? samples[frame * 2 + 1] : 0;
      this.writeFrame++;
      if (this.bufferedFrames > this.capacity) this.readFrame = this.writeFrame - this.capacity;
    }
    if (this.bufferedFrames > 4800) this.readFrame = this.writeFrame - Math.min(1920, this.capacity);
  }
  read(left, right) {
    left.fill(0); right.fill(0);
    if (!this.started) { if (this.bufferedFrames < this.prebuffer) return; this.started = true; }
    for (let frame = 0; frame < left.length; frame++) {
      if (this.bufferedFrames < 2) { this.started = false; break; }
      const integer = Math.floor(this.readFrame), fraction = this.readFrame - integer;
      const current = integer % this.capacity * 2, next = (integer + 1) % this.capacity * 2;
      left[frame] = this.samples[current] * (1 - fraction) + this.samples[next] * fraction;
      right[frame] = this.samples[current + 1] * (1 - fraction) + this.samples[next + 1] * fraction;
      this.readFrame += this.step;
    }
  }
}

if (typeof registerProcessor === 'function') {
  class VilaPcmPlayer extends AudioWorkletProcessor {
    constructor() {
      super(); this.queue = new PcmQueue(sampleRate);
      this.port.onmessage = event => {
        if (event.data?.samples instanceof ArrayBuffer) this.queue.push(new Float32Array(event.data.samples));
        this.port.postMessage({ consumed: true });
      };
    }
    process(_inputs, outputs) {
      const channels = outputs[0];
      if (channels?.length >= 2) this.queue.read(channels[0], channels[1]);
      return true;
    }
  }
  registerProcessor('vila-pcm-player', VilaPcmPlayer);
}
