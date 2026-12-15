import { describe, expect, it } from 'vitest';
import {
  buildExportFileName,
  encodeStereoFlacBytes,
  encodeStereoMp3Bytes,
  encodeStereoWavBuffer,
  renderProcessedPcm,
  type LibFlacInstance,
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
  it('builds descriptive export filenames with format extension', () => {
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
        format: 'mp3',
      })
    ).toBe('梁祝_-5st_0m12s-1m45s.mp3');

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
        format: 'flac',
      })
    ).toBe('etude_+2st_75pct.flac');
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
    expect(
      String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3))
    ).toBe('RIFF');
    expect(
      String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11))
    ).toBe('WAVE');
    expect(view.getInt16(44 + 12, true)).toBe(32767);
    expect(view.getInt16(44 + 14, true)).toBe(-32768);
  });

  it('encodes 192kbps stereo MP3 significantly smaller than WAV', async () => {
    const sr = 44100;
    const { left, right } = createSineStereo(sr, 1.0, 440);
    const mp3 = await encodeStereoMp3Bytes(left, right, sr);
    const wavBytes = 44 + sr * 4;

    // 192 kbps * 1 sec ≈ 24 KB (vs ~176 KB WAV)
    expect(mp3.byteLength).toBeGreaterThan(18000);
    expect(mp3.byteLength).toBeLessThan(wavBytes / 4);
    // Check MPEG frame sync header (0xFF 0xFB or 0xFF 0xFA)
    expect(mp3[0]).toBe(0xff);
    expect((mp3[1] & 0xe0) === 0xe0).toBe(true);
  });

  it('encodes lossless stereo FLAC with valid fLaC magic header and smaller than WAV', async () => {
    const sr = 44100;
    const { left, right } = createSineStereo(sr, 1.0, 440);
    // Load self-contained asm.js libflac variant for Node test runner
    const libflacModule = (await import('libflacjs/dist/libflac.js')) as unknown as {
      default?: LibFlacInstance;
    } & LibFlacInstance;
    const flacInstance: LibFlacInstance = libflacModule.default ?? libflacModule;
    if (!flacInstance.isReady()) {
      await new Promise<void>((resolve) => flacInstance.on('ready', () => resolve()));
    }

    const flac = await encodeStereoFlacBytes(left, right, sr, undefined, flacInstance);
    const wavBytes = 44 + sr * 4;

    expect(String.fromCharCode(flac[0], flac[1], flac[2], flac[3])).toBe('fLaC');
    expect(flac.byteLength).toBeGreaterThan(1000);
    expect(flac.byteLength).toBeLessThan(wavBytes);
  });
});
