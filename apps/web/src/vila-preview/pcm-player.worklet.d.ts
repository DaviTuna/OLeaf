export class PcmQueue {
  constructor(outputRate?: number, capacity?: number, prebuffer?: number);
  readonly bufferedFrames: number;
  push(samples: Float32Array): void;
  read(left: Float32Array, right: Float32Array): void;
}
