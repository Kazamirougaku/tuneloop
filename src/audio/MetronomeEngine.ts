/**
 * High-precision Lookahead Scheduler Metronome Engine (30–400 BPM).
 * Uses AudioContext.currentTime to prevent timing drift even at 400 BPM.
 */
export class MetronomeEngine {
  private ctx: AudioContext;
  private masterGain: GainNode;

  private running = false;
  private bpm = 90;
  private beatsPerMeasure = 4;
  private accentFirstBeat = true;
  private volume = 0.7;
  private muted = false;

  private currentBeat = 0;
  private nextNoteTime = 0;
  private timerId: number | null = null;

  private readonly lookaheadMs = 25;
  private readonly scheduleAheadTimeSec = 0.12;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.volume;
    this.masterGain.connect(ctx.destination);
  }

  public isRunning(): boolean {
    return this.running;
  }

  public start(): void {
    if (this.running) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    this.running = true;
    this.currentBeat = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.03;

    this.scheduler();
    this.timerId = window.setInterval(() => this.scheduler(), this.lookaheadMs);
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    this.currentBeat = 0;
  }

  private scheduler(): void {
    if (!this.running) return;
    while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadTimeSec) {
      this.scheduleClick(this.currentBeat, this.nextNoteTime);
      this.advanceBeat();
    }
  }

  private advanceBeat(): void {
    const secondsPerBeat = 60.0 / this.bpm;
    this.nextNoteTime += secondsPerBeat;
    this.currentBeat = (this.currentBeat + 1) % this.beatsPerMeasure;
  }

  private scheduleClick(beatIndex: number, time: number): void {
    const isAccent = this.accentFirstBeat && beatIndex === 0;

    // Synthesize crisp woodblock-style percussive click
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    const startFreq = isAccent ? 1560 : 980;
    const endFreq = isAccent ? 1040 : 680;
    const peakGain = isAccent ? 0.95 : 0.62;
    const duration = isAccent ? 0.034 : 0.026;

    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + duration);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0008, time + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(time);
    osc.stop(time + duration + 0.005);
  }

  public setBpm(bpm: number): void {
    this.bpm = Math.max(30, Math.min(400, Math.round(bpm)));
  }

  public setBeatsPerMeasure(beats: number): void {
    this.beatsPerMeasure = Math.max(1, Math.min(12, Math.round(beats)));
    if (this.currentBeat >= this.beatsPerMeasure) {
      this.currentBeat = 0;
    }
  }

  public setAccentFirstBeat(accent: boolean): void {
    this.accentFirstBeat = accent;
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
