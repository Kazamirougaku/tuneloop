import type { DroneTone } from '../storage/settingsStore';
import { midiToFrequency } from '../music/theory';

/**
 * Web Audio API real-time Drone Synthesizer supporting:
 * - Clarinet (odd-harmonic PeriodicWave + warm low-pass filter + smooth envelope)
 * - Flute (fundamental + gentle 2nd/3rd harmonics + soft low-pass filter)
 * - Sine (pure sine oscillator)
 */
export class DroneSynth {
  private ctx: AudioContext;
  private masterGain: GainNode;
  private envelopeGain: GainNode | null = null;
  private osc: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;

  private clarinetWave: PeriodicWave | null = null;
  private fluteWave: PeriodicWave | null = null;

  private playing = false;
  private tone: DroneTone = 'clarinet';
  private midi = 69; // A4
  private a4CentsOffset = 0;
  private volume = 0.5;
  private muted = false;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.volume;
    this.masterGain.connect(ctx.destination);
    this.buildPeriodicWaves();
  }

  private buildPeriodicWaves(): void {
    // Clarinet: odd harmonics dominant (1, 3, 5, 7, 9) with gentle woody warmth
    const clarinetReal = new Float32Array(12);
    const clarinetImag = new Float32Array(12);
    clarinetImag[1] = 1.0;
    clarinetImag[2] = 0.04;
    clarinetImag[3] = 0.48;
    clarinetImag[4] = 0.03;
    clarinetImag[5] = 0.24;
    clarinetImag[7] = 0.12;
    clarinetImag[9] = 0.06;
    clarinetImag[11] = 0.03;
    this.clarinetWave = this.ctx.createPeriodicWave(clarinetReal, clarinetImag, {
      disableNormalization: false,
    });

    // Flute: pure fundamental with soft 2nd & 3rd harmonics
    const fluteReal = new Float32Array(6);
    const fluteImag = new Float32Array(6);
    fluteImag[1] = 1.0;
    fluteImag[2] = 0.28;
    fluteImag[3] = 0.09;
    fluteImag[4] = 0.025;
    this.fluteWave = this.ctx.createPeriodicWave(fluteReal, fluteImag, {
      disableNormalization: false,
    });
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public start(): void {
    if (this.playing) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    const freq = midiToFrequency(this.midi, this.a4CentsOffset);

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    this.applyToneToNodes(osc, filter, freq);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.55, now + 0.04);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    osc.start(now);

    this.osc = osc;
    this.filter = filter;
    this.envelopeGain = env;
    this.playing = true;
  }

  public stop(): void {
    if (!this.playing) return;
    const now = this.ctx.currentTime;
    const osc = this.osc;
    const env = this.envelopeGain;
    const filter = this.filter;

    this.osc = null;
    this.envelopeGain = null;
    this.filter = null;
    this.playing = false;

    if (env && osc) {
      try {
        env.gain.cancelScheduledValues(now);
        env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), now);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
        osc.stop(now + 0.07);
        osc.onended = () => {
          try {
            osc.disconnect();
            filter?.disconnect();
            env.disconnect();
          } catch {
            // Ignore
          }
        };
      } catch {
        // Ignore
      }
    }
  }

  private applyToneToNodes(osc: OscillatorNode, filter: BiquadFilterNode, freq: number): void {
    const now = this.ctx.currentTime;
    osc.frequency.setValueAtTime(freq, now);

    if (this.tone === 'clarinet' && this.clarinetWave) {
      osc.setPeriodicWave(this.clarinetWave);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(2800, Math.max(700, freq * 4.2)), now);
      filter.Q.setValueAtTime(0.9, now);
    } else if (this.tone === 'flute' && this.fluteWave) {
      osc.setPeriodicWave(this.fluteWave);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(3400, Math.max(900, freq * 3.5)), now);
      filter.Q.setValueAtTime(0.6, now);
    } else {
      osc.type = 'sine';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(16000, now);
      filter.Q.setValueAtTime(0.5, now);
    }
  }

  public setTone(tone: DroneTone): void {
    if (this.tone === tone) return;
    this.tone = tone;
    if (this.playing && this.osc && this.filter) {
      const freq = midiToFrequency(this.midi, this.a4CentsOffset);
      this.applyToneToNodes(this.osc, this.filter, freq);
    }
  }

  public setPitch(midi: number, a4CentsOffset: number): void {
    this.midi = midi;
    this.a4CentsOffset = a4CentsOffset;
    if (this.playing && this.osc && this.filter) {
      const now = this.ctx.currentTime;
      const freq = midiToFrequency(this.midi, this.a4CentsOffset);
      this.osc.frequency.setTargetAtTime(freq, now, 0.015);
      if (this.tone === 'clarinet') {
        this.filter.frequency.setTargetAtTime(
          Math.min(2800, Math.max(700, freq * 4.2)),
          now,
          0.02
        );
      } else if (this.tone === 'flute') {
        this.filter.frequency.setTargetAtTime(
          Math.min(3400, Math.max(900, freq * 3.5)),
          now,
          0.02
        );
      }
    }
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.updateMasterGain();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.updateMasterGain();
  }

  private updateMasterGain(): void {
    const now = this.ctx.currentTime;
    const target = this.muted ? 0 : this.volume;
    this.masterGain.gain.setTargetAtTime(target, now, 0.015);
  }

  public dispose(): void {
    this.stop();
    try {
      this.masterGain.disconnect();
    } catch {
      // Ignore
    }
  }
}
