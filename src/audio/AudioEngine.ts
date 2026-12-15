import { exportProcessedAudioBlob, type ExportFormat } from './AudioExporter';
import { DroneSynth } from './DroneSynth';
import { transcodeToWavArrayBuffer } from './FfmpegFallback';
import { unlockIosAudio } from './iosAudioUnlock';
import { MetronomeEngine } from './MetronomeEngine';

export interface WaveformLayer {
  peaks: Float32Array;
  rms: Float32Array;
  length: number;
}

export interface WaveformData {
  overview: WaveformLayer;
  highRes: WaveformLayer;
  duration: number;
  sampleRate: number;
}

function buildWaveformLayer(
  left: Float32Array,
  right: Float32Array,
  bucketCount: number
): WaveformLayer {
  const total = left.length;
  const count = Math.max(1, Math.min(bucketCount, total));
  const peaks = new Float32Array(count);
  const rms = new Float32Array(count);
  const samplesPerBucket = total / count;

  for (let i = 0; i < count; i++) {
    const start = Math.floor(i * samplesPerBucket);
    const end = Math.max(start + 1, Math.min(total, Math.floor((i + 1) * samplesPerBucket)));
    // Stride if bucket is huge to keep decoding instant even for 1-hour tracks
    const span = end - start;
    const step = span > 256 ? Math.floor(span / 256) : 1;

    let maxAbs = 0;
    let sumSq = 0;
    let counted = 0;

    for (let s = start; s < end; s += step) {
      const sample = (left[s] + right[s]) * 0.5;
      const abs = Math.abs(sample);
      if (abs > maxAbs) maxAbs = abs;
      sumSq += sample * sample;
      counted++;
    }

    peaks[i] = Math.min(1, maxAbs);
    rms[i] = Math.min(1, counted > 0 ? Math.sqrt(sumSq / counted) : 0);
  }

  return { peaks, rms, length: count };
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private workletLoaded = false;
  private workletInitPromise: Promise<void> | null = null;

  private droneSynth: DroneSynth | null = null;
  private metronomeEngine: MetronomeEngine | null = null;

  private decodedBuffer: AudioBuffer | null = null;
  private duration = 0;
  private sampleRate = 44100;
  private currentTime = 0;
  private musicPlaying = false;
  private hasTrack = false;

  private speed = 100;
  private semitones = 0;
  private musicVolume = 0.85;
  private musicMuted = false;

  private loopEnabled = false;
  private loopA = 0;
  private loopB = 0;

  private onPositionCb?: (timeSec: number) => void;
  private onMusicPlayStateCb?: (playing: boolean) => void;

  public setCallbacks(callbacks: {
    onPosition?: (timeSec: number) => void;
    onMusicPlayState?: (playing: boolean) => void;
  }): void {
    this.onPositionCb = callbacks.onPosition;
    this.onMusicPlayStateCb = callbacks.onMusicPlayState;
  }

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.sampleRate = this.ctx.sampleRate;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicMuted ? 0 : this.musicVolume;
      this.musicGain.connect(this.ctx.destination);

      this.droneSynth = new DroneSynth(this.ctx);
      this.metronomeEngine = new MetronomeEngine(this.ctx);
    }
    return this.ctx;
  }

  public async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    await unlockIosAudio(ctx);
  }

  public getDrone(): DroneSynth {
    this.ensureContext();
    return this.droneSynth!;
  }

  public getMetronome(): MetronomeEngine {
    this.ensureContext();
    return this.metronomeEngine!;
  }

  private async ensureWorklet(): Promise<AudioWorkletNode> {
    const ctx = this.ensureContext();
    if (this.workletNode) return this.workletNode;

    if (!this.workletInitPromise) {
      this.workletInitPromise = (async () => {
        if (!ctx.audioWorklet) {
          throw new Error('目前瀏覽器不支援 AudioWorklet，請使用最新版 Safari 或 Chrome。');
        }
        if (!this.workletLoaded) {
          const base = import.meta.env.BASE_URL || './';
          const normalizedBase = base.endsWith('/') ? base : `${base}/`;
          const workletUrl = `${normalizedBase}worklets/soundtouch-processor.js`;
          await ctx.audioWorklet.addModule(workletUrl);
          this.workletLoaded = true;
        }

        const node = new AudioWorkletNode(ctx, 'soundtouch-processor', {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });

        node.port.onmessage = (event) => {
          const msg = event.data;
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'position' && typeof msg.sample === 'number') {
            this.currentTime = Math.max(0, Math.min(this.duration, msg.sample / this.sampleRate));
            this.onPositionCb?.(this.currentTime);
          } else if (msg.type === 'ended') {
            this.musicPlaying = false;
            this.currentTime = this.duration;
            this.onPositionCb?.(this.currentTime);
            this.onMusicPlayStateCb?.(false);
          }
        };

        node.connect(this.musicGain!);
        this.workletNode = node;

        // Sync initial params
        this.workletNode.port.postMessage({
          type: 'params',
          tempo: this.speed / 100,
          semitones: this.semitones,
        });
      })();
    }

    try {
      await this.workletInitPromise;
    } catch (err) {
      this.workletInitPromise = null;
      throw err;
    }

    return this.workletNode!;
  }

  public async loadAudioBlob(
    blob: Blob,
    fileName: string,
    onStatus?: (msg: string) => void
  ): Promise<{ waveform: WaveformData; usedFallback: boolean }> {
    const ctx = this.ensureContext();
    const worklet = await this.ensureWorklet();

    onStatus?.('正在解碼音訊檔案...');
    const arrayBuffer = await blob.arrayBuffer();

    let audioBuffer: AudioBuffer;
    let usedFallback = false;

    try {
      audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    } catch {
      // Native decode failed — use on-demand single-threaded ffmpeg.wasm fallback
      usedFallback = true;
      const wavBuffer = await transcodeToWavArrayBuffer(blob, fileName, onStatus);
      onStatus?.('正在解析轉檔後的音訊...');
      audioBuffer = await ctx.decodeAudioData(wavBuffer);
    }

    onStatus?.('正在建立波形與音訊緩衝...');

    const leftCopy = new Float32Array(audioBuffer.getChannelData(0));
    const rightCopy =
      audioBuffer.numberOfChannels > 1
        ? new Float32Array(audioBuffer.getChannelData(1))
        : new Float32Array(leftCopy);

    const overview = buildWaveformLayer(leftCopy, rightCopy, 600);
    const highRes = buildWaveformLayer(leftCopy, rightCopy, 24000);

    this.decodedBuffer = audioBuffer;
    this.duration = audioBuffer.duration;
    this.sampleRate = audioBuffer.sampleRate;
    this.currentTime = 0;
    this.musicPlaying = false;
    this.hasTrack = true;
    this.onMusicPlayStateCb?.(false);
    this.onPositionCb?.(0);

    // Transfer PCM buffers cleanly to the AudioWorklet thread
    worklet.port.postMessage(
      {
        type: 'load',
        left: leftCopy,
        right: rightCopy,
        sampleRate: audioBuffer.sampleRate,
        startSample: 0,
      },
      [leftCopy.buffer, rightCopy.buffer]
    );

    // Re-sync params and loop bounds
    worklet.port.postMessage({
      type: 'params',
      tempo: this.speed / 100,
      semitones: this.semitones,
    });

    return {
      waveform: {
        overview,
        highRes,
        duration: audioBuffer.duration,
        sampleRate: audioBuffer.sampleRate,
      },
      usedFallback,
    };
  }

  public clearTrack(): void {
    this.pause();
    this.decodedBuffer = null;
    this.hasTrack = false;
    this.duration = 0;
    this.currentTime = 0;
    this.workletNode?.port.postMessage({ type: 'clear' });
    this.onPositionCb?.(0);
  }

  public async exportAudio(params: {
    startSec: number;
    endSec: number;
    semitones: number;
    speedPercent: number;
    format: ExportFormat;
    onProgress?: (percent: number) => void;
  }): Promise<Blob> {
    if (!this.decodedBuffer) {
      throw new Error('尚未載入任何音訊檔案，請先匯入音樂。');
    }
    const left = this.decodedBuffer.getChannelData(0);
    const right =
      this.decodedBuffer.numberOfChannels > 1 ? this.decodedBuffer.getChannelData(1) : left;

    return exportProcessedAudioBlob({
      left,
      right,
      sampleRate: this.decodedBuffer.sampleRate,
      startSec: params.startSec,
      endSec: params.endSec,
      semitones: params.semitones,
      speedPercent: params.speedPercent,
      format: params.format,
      onProgress: params.onProgress,
    });
  }

  public async play(): Promise<void> {
    if (!this.hasTrack || !this.workletNode) return;
    await this.unlock();

    if (this.loopEnabled && this.loopB > this.loopA + 0.05) {
      if (this.currentTime < this.loopA || this.currentTime >= this.loopB) {
        this.seek(this.loopA);
      }
    } else if (this.currentTime >= this.duration - 0.05) {
      this.seek(0);
    }

    this.workletNode.port.postMessage({ type: 'play' });
    this.musicPlaying = true;
    this.onMusicPlayStateCb?.(true);
  }

  public pause(): void {
    if (!this.musicPlaying) return;
    this.musicPlaying = false;
    this.workletNode?.port.postMessage({ type: 'pause' });
    this.onMusicPlayStateCb?.(false);
  }

  public stop(): void {
    this.musicPlaying = false;
    this.workletNode?.port.postMessage({ type: 'pause' });
    const targetSec = this.loopEnabled ? this.loopA : 0;
    this.seek(targetSec);
    this.onMusicPlayStateCb?.(false);
  }

  public seek(seconds: number): void {
    const clamped = Math.max(0, Math.min(this.duration, seconds));
    this.currentTime = clamped;
    const sample = Math.floor(clamped * this.sampleRate);
    this.workletNode?.port.postMessage({ type: 'seek', sample });
    this.onPositionCb?.(clamped);
  }

  public setSpeed(speedPercent: number): void {
    this.speed = Math.max(50, Math.min(300, Math.round(speedPercent)));
    this.workletNode?.port.postMessage({
      type: 'params',
      tempo: this.speed / 100,
    });
  }

  public setSemitones(semitones: number): void {
    this.semitones = Math.max(-12, Math.min(12, Math.round(semitones)));
    this.workletNode?.port.postMessage({
      type: 'params',
      semitones: this.semitones,
    });
  }

  public setLoop(enabled: boolean, aSeconds: number, bSeconds: number): void {
    const a = Math.max(0, Math.min(this.duration, aSeconds));
    const b = Math.max(a, Math.min(this.duration, bSeconds));
    const wasEnabled = this.loopEnabled;
    this.loopEnabled = enabled;
    this.loopA = a;
    this.loopB = b;

    if (enabled && !wasEnabled && this.hasTrack && (this.currentTime < a || this.currentTime >= b)) {
      this.currentTime = a;
      this.onPositionCb?.(a);
    }

    this.workletNode?.port.postMessage({
      type: 'loop',
      enabled,
      startSample: Math.floor(a * this.sampleRate),
      endSample: Math.floor(b * this.sampleRate),
    });
  }

  public setMusicVolume(volume: number): void {
    this.musicVolume = Math.max(0, Math.min(1, volume));
    this.updateMusicGain();
  }

  public setMusicMuted(muted: boolean): void {
    this.musicMuted = muted;
    this.updateMusicGain();
  }

  private updateMusicGain(): void {
    if (!this.ctx || !this.musicGain) return;
    const target = this.musicMuted ? 0 : this.musicVolume;
    this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.015);
  }

  public isMusicPlaying(): boolean {
    return this.musicPlaying;
  }

  public dispose(): void {
    this.pause();
    this.decodedBuffer = null;
    this.droneSynth?.dispose();
    this.metronomeEngine?.dispose();
    this.workletNode?.disconnect();
    this.musicGain?.disconnect();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
