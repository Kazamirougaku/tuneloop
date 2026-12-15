declare module 'soundtouchjs' {
  export class FifoSampleBuffer {
    frameCount: number;
    clear(): void;
    putSamples(samples: Float32Array, position?: number, numFrames?: number): void;
    receiveSamples(output: Float32Array, numFrames?: number): void;
  }

  export class Stretch {
    inputChunkSize: number;
    setParameters(sampleRate: number, sequenceMs: number, seekWindowMs: number, overlapMs: number): void;
  }

  export class SoundTouch {
    tempo: number;
    rate: number;
    pitch: number;
    pitchSemitones: number;
    stretch: Stretch;
    inputBuffer: FifoSampleBuffer;
    outputBuffer: FifoSampleBuffer;
    clear(): void;
    process(): void;
  }
}
