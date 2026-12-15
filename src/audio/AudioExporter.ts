import { SoundTouch } from 'soundtouchjs';

export interface ExportAudioOptions {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  startSec: number;
  endSec: number;
  semitones: number;
  speedPercent: number;
  onProgress?: (percent: number) => void;
}

export interface RenderedPcm {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
}

function formatTagTime(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}m${s < 10 ? '0' : ''}${s}s`;
}

export function buildExportFileName(params: {
  originalFileName: string | null;
  applyPitch: boolean;
  semitones: number;
  applySpeed: boolean;
  speedPercent: number;
  applyAbRange: boolean;
  abA: number;
  abB: number;
  duration: number;
}): string {
  const {
    originalFileName,
    applyPitch,
    semitones,
    applySpeed,
    speedPercent,
    applyAbRange,
    abA,
    abB,
    duration,
  } = params;

  const baseName = (originalFileName ?? 'tuneloop-export')
    .replace(/\.[^/.]+$/, '')
    .trim() || 'tuneloop-export';

  const tags: string[] = [];

  if (applyPitch && semitones !== 0) {
    tags.push(`${semitones > 0 ? `+${semitones}` : semitones}st`);
  }
  if (applySpeed && speedPercent !== 100) {
    tags.push(`${speedPercent}pct`);
  }
  const isTrimmed = applyAbRange && duration > 0 && (abA > 0.05 || abB < duration - 0.05);
  if (isTrimmed) {
    tags.push(`${formatTagTime(abA)}-${formatTagTime(abB)}`);
  }

  return tags.length > 0 ? `${baseName}_${tags.join('_')}.wav` : `${baseName}_export.wav`;
}

/**
 * Offline PCM renderer supporting AB trimming, SoundTouch pitch shifting, and tempo scaling.
 * Yields periodically so the browser UI remains responsive and progress updates smoothly.
 */
export async function renderProcessedPcm(options: ExportAudioOptions): Promise<RenderedPcm> {
  const { left, right, sampleRate, onProgress } = options;
  const totalSamples = left.length;

  const startSample = Math.max(0, Math.min(totalSamples, Math.floor(options.startSec * sampleRate)));
  const endSample = Math.max(
    startSample,
    Math.min(totalSamples, Math.floor(options.endSec * sampleRate))
  );
  const inputFrames = endSample - startSample;

  if (inputFrames <= 0) {
    throw new Error('匯出區間長度為 0，請確認 A/B 區間設定。');
  }

  const semitones = Math.max(-12, Math.min(12, Math.round(options.semitones)));
  const tempo = Math.max(0.5, Math.min(3.0, options.speedPercent / 100));

  // Fast lossless path when neither pitch nor speed needs DSP processing
  if (semitones === 0 && Math.abs(tempo - 1.0) < 1e-6) {
    onProgress?.(50);
    const outL = left.slice(startSample, endSample);
    const outR = right.slice(startSample, endSample);
    onProgress?.(100);
    return { left: outL, right: outR, sampleRate };
  }

  // Offline SoundTouch DSP pass
  const st = new SoundTouch();
  st.stretch.setParameters(sampleRate, 0, 0, 8);
  st.tempo = tempo;
  st.pitchSemitones = semitones;

  const reqFrames = Math.max(
    4096,
    Math.ceil(st.stretch.inputChunkSize * Math.max(1, st.rate)) + 512
  );
  const feedInterleaved = new Float32Array(reqFrames * 2);

  const outputChunks: Float32Array[] = [];
  let totalOutputFrames = 0;

  let readPos = 0;
  let lastYield = typeof performance !== 'undefined' ? performance.now() : 0;

  const drainOutput = () => {
    const avail = st.outputBuffer.frameCount;
    if (avail > 0) {
      const chunk = new Float32Array(avail * 2);
      st.outputBuffer.receiveSamples(chunk, avail);
      outputChunks.push(chunk);
      totalOutputFrames += avail;
    }
  };

  while (readPos < inputFrames) {
    const framesToFeed = Math.min(reqFrames, inputFrames - readPos);
    for (let i = 0; i < framesToFeed; i++) {
      const srcIdx = startSample + readPos + i;
      feedInterleaved[i * 2] = left[srcIdx];
      feedInterleaved[i * 2 + 1] = right[srcIdx];
    }
    st.inputBuffer.putSamples(feedInterleaved, 0, framesToFeed);
    readPos += framesToFeed;

    st.process();
    drainOutput();

    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (now - lastYield > 24) {
      onProgress?.(Math.min(92, Math.round((readPos / inputFrames) * 90)));
      await new Promise((r) => setTimeout(r, 0));
      lastYield = typeof performance !== 'undefined' ? performance.now() : 0;
    }
  }

  // Flush final SoundTouch overlap tail with silence padding
  const flushFrames = reqFrames;
  const zeroPad = new Float32Array(flushFrames * 2);
  st.inputBuffer.putSamples(zeroPad, 0, flushFrames);
  st.process();
  drainOutput();

  // Trim to exact expected output length (avoids trailing silent pad)
  const expectedFrames = Math.max(1, Math.round(inputFrames / tempo));
  const finalFrames = Math.min(totalOutputFrames, expectedFrames);

  const outL = new Float32Array(finalFrames);
  const outR = new Float32Array(finalFrames);

  let written = 0;
  for (const chunk of outputChunks) {
    const chunkFrames = chunk.length / 2;
    const copyFrames = Math.min(chunkFrames, finalFrames - written);
    for (let i = 0; i < copyFrames; i++) {
      outL[written + i] = chunk[i * 2];
      outR[written + i] = chunk[i * 2 + 1];
    }
    written += copyFrames;
    if (written >= finalFrames) break;
  }

  onProgress?.(98);
  return { left: outL, right: outR, sampleRate };
}

/**
 * Encode stereo Float32 PCM channels into a standard 16-bit PCM WAV Blob.
 */
export function encodeStereoWavBuffer(left: Float32Array, right: Float32Array, sampleRate: number): ArrayBuffer {
  const numFrames = Math.min(left.length, right.length);
  const numChannels = 2;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? Math.round(l * 32768) : Math.round(l * 32767), true);
    view.setInt16(offset + 2, r < 0 ? Math.round(r * 32768) : Math.round(r * 32767), true);
    offset += 4;
  }

  return buffer;
}

export async function exportProcessedWavBlob(options: ExportAudioOptions): Promise<Blob> {
  const pcm = await renderProcessedPcm(options);
  const wavBuf = encodeStereoWavBuffer(pcm.left, pcm.right, pcm.sampleRate);
  options.onProgress?.(100);
  return new Blob([wavBuf], { type: 'audio/wav' });
}
