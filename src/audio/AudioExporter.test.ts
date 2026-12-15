import { describe, expect, it } from 'vitest';
import {
  buildExportFileName,
  encodeStereoWavBuffer,
  renderProcessedPcm,
} from './AudioExporter';

function createSineStereo(sampleRate: number, seconds: number, freq: number) {
  const n = Math.floor(sampleRate * seconds);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = 0.5 * Math.sin((2 * Math.PI * freq * i) / sampleRate);
    left[i] = v;
    right[i] = v;
  }
  return { left, right };
}

describe('AudioExporter', () => {
  it('builds descriptive export filenames with pitch, speed, and AB trim tags', () => {
    expect(
      buildExportFileName({
        originalFileName: '梁祝.mp3',
        applyPitch: true,
        semitones: -5,
        applySpeed: false,
        speedPercent: 80,
        applyAbRange: true,
        abA: 12,
        abB: 105,
        duration: 240,
      })
    ).toBe('梁祝_-5st_0m12s-1m45s.wav');

    expect(
      buildExportFileName({
        originalFileName: 'etude.wav',
        applyPitch: true,
        semitones: 2,
        applySpeed: true,
        speedPercent: 75,
        applyAbRange: true,
        abA: 0,
        abB: 60,
        duration: 60,
      })
    ).toBe('etude_+2st_75pct.wav');
  });

  it('slices exact AB range without DSP when semitones=0 and speed=100%', async () => {
    const sr = 22050;
    const { left, right } = createSineStereo(sr, 2.0, 440);
    const pcm = await renderProcessedPcm({
      left,
      right,
      sampleRate: sr,
      startSec: 0.5,
      endSec: 1.5,
      semitones: 0,
      speedPercent: 100,
    });
    expect(pcm.left.length).toBe(sr);
    expect(pcm.right.length).toBe(sr);
  });

  it('renders pitch-shifted audio with SoundTouch offline and preserves duration', async () => {
    const sr = 44100;
    const { left, right } = createSineStereo(sr, 1.0, 440);
    const pcm = await renderProcessedPcm({
      left,
      right,
      sampleRate: sr,
      startSec: 0,
      endSec: 1.0,
      semitones: -5,
      speedPercent: 100,
    });
    expect(pcm.left.length).toBe(sr);

    // Ensure output is non-silent valid audio
    let maxAmp = 0;
    for (let i = 0; i < pcm.left.length; i++) {
      const a = Math.abs(pcm.left[i]);
      if (a > maxAmp) maxAmp = a;
    }
    expect(maxAmp).toBeGreaterThan(0.1);
    expect(maxAmp).toBeLessThanOrEqual(1.0);
  });

  it('encodes valid 16-bit stereo RIFF/WAVE header and data', () => {
    const left = new Float32Array([0, 0.5, -0.5, 1]);
    const right = new Float32Array([0, -0.5, 0.5, -1]);
    const buf = encodeStereoWavBuffer(left, right, 44100);
    const view = new DataView(buf);

    expect(buf.byteLength).toBe(44 + 4 * 4);
    expect(String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3))).toBe('RIFF');
    expect(String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11))).toBe('WAVE');
    expect(view.getUint16(22, true)).toBe(2); // stereo
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint16(34, true)).toBe(16); // 16-bit
    expect(view.getUint32(40, true)).toBe(16); // data bytes
    expect(view.getInt16(44 + 12, true)).toBe(32767);
    expect(view.getInt16(44 + 14, true)).toBe(-32768);
  });
});
