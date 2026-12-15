import { SoundTouch } from 'soundtouchjs';

export type ExportFormat = 'mp3' | 'flac' | 'wav';

export const MP3_BITRATE_KBPS = 192;

export interface ExportAudioOptions {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
  startSec: number;
  endSec: number;
  semitones: number;
  speedPercent: number;
  format: ExportFormat;
  onProgress?: (percent: number) => void;
}

export interface RenderedPcm {
  left: Float32Array;
  right: Float32Array;
  sampleRate: number;
}

interface FlacMetadata {
  min_framesize: number;
  max_framesize: number;
  total_samples: number;
  md5sum: string;
}

export interface LibFlacInstance {
  isReady: () => boolean;
  on: (event: string, cb: () => void) => void;
  create_libflac_encoder: (
    sampleRate: number,
    channels: number,
    bps: number,
    compressionLevel: number,
    totalSamples: number,
    isVerify: boolean,
    blockSize: number
  ) => number;
  init_encoder_stream: (
    encoder: number,
    writeCb: (data: Uint8Array, bytes: number, samples: number, currentFrame: number) => void,
    metadataCb?: (meta: FlacMetadata) => void
  ) => number;
  FLAC__stream_encoder_process_interleaved: (
    encoder: number,
    buffer: Int32Array,
    numSamples: number
  ) => boolean | number;
  FLAC__stream_encoder_finish: (encoder: number) => boolean | number;
  FLAC__stream_encoder_delete: (encoder: number) => void;
}

let cachedFlacPromise: Promise<LibFlacInstance> | null = null;

async function loadLibFlac(): Promise<LibFlacInstance> {
  if (cachedFlacPromise) return cachedFlacPromise;

  cachedFlacPromise = (async () => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      throw new Error('FLAC 編碼器需要瀏覽器環境或外部傳入 libflac 實例。');
    }

    const win = window as unknown as {
      Flac?: LibFlacInstance;
      FLAC_SCRIPT_LOCATION?: string;
    };

    if (!win.Flac) {
      const base = import.meta.env.BASE_URL || './';
      const normalizedBase = base.endsWith('/') ? base : `${base}/`;
      const wasmDir = `${normalizedBase}wasm/`;
      win.FLAC_SCRIPT_LOCATION = wasmDir;

      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `${wasmDir}libflac.min.wasm.js`;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('無法載入離線 FLAC 編碼核心。'));
        document.head.appendChild(script);
      });
    }

    const flac = win.Flac;
    if (!flac) {
      throw new Error('FLAC 編碼核心初始化失敗。');
    }

    if (!flac.isReady()) {
      await new Promise<void>((resolve) => {
        flac.on('ready', () => resolve());
      });
    }
    return flac;
  })().catch((err) => {
    cachedFlacPromise = null;
    throw err;
  });

  return cachedFlacPromise;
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
  format: ExportFormat;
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
    format,
  } = params;

  const baseName =
    (originalFileName ?? 'tuneloop-export').replace(/\.[^/.]+$/, '').trim() || 'tuneloop-export';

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

  return tags.length > 0 ? `${baseName}_${tags.join('_')}.${format}` : `${baseName}_export.${format}`;
}

export function estimateExportSizeBytes(durationSec: number, format: ExportFormat): number {
  const sec = Math.max(0, durationSec);
  if (format === 'mp3') {
    return Math.round((MP3_BITRATE_KBPS * 1000 / 8) * sec);
  }
  if (format === 'flac') {
    // Stereo 44.1kHz 16-bit lossless FLAC averages ~52% of raw PCM
    return Math.round(44100 * 4 * 0.52 * sec);
  }
  // 16-bit stereo 44.1kHz WAV
  return Math.round(44100 * 4 * sec) + 44;
}

function floatToInt16(sample: number): number {
  const clamped = Math.max(-1, Math.min(1, sample));
  return clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
}

/**
 * Offline PCM renderer supporting AB trimming, SoundTouch pitch shifting, and tempo scaling.
 * Yields periodically so the browser UI remains responsive and progress updates smoothly.
 */
export async function renderProcessedPcm(
  options: Omit<ExportAudioOptions, 'format'>
): Promise<RenderedPcm> {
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
    onProgress?.(100);
    return {
      left: left.slice(startSample, endSample),
      right: right.slice(startSample, endSample),
      sampleRate,
    };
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
      onProgress?.(Math.min(95, Math.round((readPos / inputFrames) * 95)));
      await new Promise((r) => setTimeout(r, 0));
      lastYield = typeof performance !== 'undefined' ? performance.now() : 0;
    }
  }

  // Flush final SoundTouch overlap tail with silence padding
  const zeroPad = new Float32Array(reqFrames * 2);
  st.inputBuffer.putSamples(zeroPad, 0, reqFrames);
  st.process();
  drainOutput();

  // Trim to exact expected output length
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

  onProgress?.(100);
  return { left: outL, right: outR, sampleRate };
}

/**
 * Encode stereo Float32 PCM channels into a standard 16-bit PCM WAV ArrayBuffer.
 */
export function encodeStereoWavBuffer(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number
): ArrayBuffer {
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
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    view.setInt16(offset, floatToInt16(left[i]), true);
    view.setInt16(offset + 2, floatToInt16(right[i]), true);
    offset += 4;
  }

  return buffer;
}

/**
 * Encode stereo Float32 PCM into 192 kbps MP3 using pure-JS @breezystack/lamejs (100% offline).
 */
export async function encodeStereoMp3Bytes(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  onProgress?: (percent: number) => void
): Promise<Uint8Array> {
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  const numFrames = Math.min(left.length, right.length);
  const encoder = new Mp3Encoder(2, sampleRate, MP3_BITRATE_KBPS);

  const chunkSize = 1152 * 16; // 18432 frames per pass
  const leftChunk = new Int16Array(chunkSize);
  const rightChunk = new Int16Array(chunkSize);

  const mp3Parts: Uint8Array[] = [];
  let totalBytes = 0;
  let lastYield = typeof performance !== 'undefined' ? performance.now() : 0;

  for (let offset = 0; offset < numFrames; offset += chunkSize) {
    const count = Math.min(chunkSize, numFrames - offset);
    for (let i = 0; i < count; i++) {
      leftChunk[i] = floatToInt16(left[offset + i]);
      rightChunk[i] = floatToInt16(right[offset + i]);
    }

    const lSlice = count === chunkSize ? leftChunk : leftChunk.subarray(0, count);
    const rSlice = count === chunkSize ? rightChunk : rightChunk.subarray(0, count);
    const encoded = encoder.encodeBuffer(lSlice, rSlice);
    if (encoded.length > 0) {
      const copy = new Uint8Array(encoded.length);
      copy.set(encoded);
      mp3Parts.push(copy);
      totalBytes += copy.length;
    }

    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    if (now - lastYield > 24) {
      onProgress?.(Math.min(95, Math.round(((offset + count) / numFrames) * 95)));
      await new Promise((r) => setTimeout(r, 0));
      lastYield = typeof performance !== 'undefined' ? performance.now() : 0;
    }
  }

  const tail = encoder.flush();
  if (tail.length > 0) {
    const copy = new Uint8Array(tail.length);
    copy.set(tail);
    mp3Parts.push(copy);
    totalBytes += copy.length;
  }

  const merged = new Uint8Array(totalBytes);
  let pos = 0;
  for (const part of mp3Parts) {
    merged.set(part, pos);
    pos += part.length;
  }

  onProgress?.(100);
  return merged;
}

function patchFlacStreamInfo(merged: Uint8Array, metadata: FlacMetadata): void {
  // Native FLAC starts with "fLaC" (bytes 0..3), followed immediately by STREAMINFO block (offset 4)
  if (
    merged.length < 42 ||
    merged[0] !== 0x66 || // f
    merged[1] !== 0x4c || // L
    merged[2] !== 0x61 || // a
    merged[3] !== 0x43 // C
  ) {
    return;
  }

  const offset = 4;
  const view = new DataView(merged.buffer, merged.byteOffset, merged.byteLength);

  // min_framesize (24-bit big-endian at bytes 8..10 after block header)
  view.setUint8(offset + 8, (metadata.min_framesize >>> 16) & 0xff);
  view.setUint8(offset + 9, (metadata.min_framesize >>> 8) & 0xff);
  view.setUint8(offset + 10, metadata.min_framesize & 0xff);

  // max_framesize (24-bit big-endian at bytes 11..13)
  view.setUint8(offset + 11, (metadata.max_framesize >>> 16) & 0xff);
  view.setUint8(offset + 12, (metadata.max_framesize >>> 8) & 0xff);
  view.setUint8(offset + 13, metadata.max_framesize & 0xff);

  // total_samples (36-bit big-endian: lower 4 bits of byte 17 + bytes 18..21)
  const total = metadata.total_samples;
  const high4 = Math.floor(total / 0x100000000) & 0x0f;
  const byte17 = view.getUint8(offset + 17);
  view.setUint8(offset + 17, (byte17 & 0xf0) | high4);
  view.setUint32(offset + 18, total >>> 0, false);

  // 16-byte MD5 signature at bytes 22..37
  if (metadata.md5sum && metadata.md5sum.length >= 32) {
    for (let i = 0; i < 16; i++) {
      view.setUint8(offset + 22 + i, parseInt(metadata.md5sum.substring(i * 2, i * 2 + 2), 16));
    }
  }
}

/**
 * Encode stereo Float32 PCM into lossless 16-bit FLAC using precached libflac WASM (100% offline).
 */
export async function encodeStereoFlacBytes(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  onProgress?: (percent: number) => void,
  flacOverride?: LibFlacInstance
): Promise<Uint8Array> {
  const flac = flacOverride ?? (await loadLibFlac());
  const numFrames = Math.min(left.length, right.length);

  const encoder = flac.create_libflac_encoder(sampleRate, 2, 16, 5, numFrames, false, 0);
  if (encoder === 0) {
    throw new Error('無法建立 FLAC 編碼器。');
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let finalMeta: FlacMetadata | null = null;

  try {
    const status = flac.init_encoder_stream(
      encoder,
      (encodedData: Uint8Array) => {
        const copy = new Uint8Array(encodedData.length);
        copy.set(encodedData);
        chunks.push(copy);
        totalBytes += copy.length;
      },
      (meta: FlacMetadata) => {
        finalMeta = meta;
      }
    );

    if (status !== 0) {
      throw new Error(`FLAC 編碼器初始化失敗（代碼 ${status}）。`);
    }

    const chunkFrames = 16384;
    const interleaved = new Int32Array(chunkFrames * 2);
    let lastYield = typeof performance !== 'undefined' ? performance.now() : 0;

    for (let offset = 0; offset < numFrames; offset += chunkFrames) {
      const count = Math.min(chunkFrames, numFrames - offset);
      for (let i = 0; i < count; i++) {
        interleaved[i * 2] = floatToInt16(left[offset + i]);
        interleaved[i * 2 + 1] = floatToInt16(right[offset + i]);
      }

      const slice = count === chunkFrames ? interleaved : interleaved.subarray(0, count * 2);
      const ok = flac.FLAC__stream_encoder_process_interleaved(encoder, slice, count);
      if (!ok) {
        throw new Error('FLAC 編碼過程發生錯誤。');
      }

      const now = typeof performance !== 'undefined' ? performance.now() : 0;
      if (now - lastYield > 24) {
        onProgress?.(Math.min(95, Math.round(((offset + count) / numFrames) * 95)));
        await new Promise((r) => setTimeout(r, 0));
        lastYield = typeof performance !== 'undefined' ? performance.now() : 0;
      }
    }

    flac.FLAC__stream_encoder_finish(encoder);
  } finally {
    flac.FLAC__stream_encoder_delete(encoder);
  }

  const merged = new Uint8Array(totalBytes);
  let pos = 0;
  for (const c of chunks) {
    merged.set(c, pos);
    pos += c.length;
  }

  if (finalMeta) {
    patchFlacStreamInfo(merged, finalMeta);
  }

  onProgress?.(100);
  return merged;
}

export async function exportProcessedAudioBlob(options: ExportAudioOptions): Promise<Blob> {
  const needsDsp =
    Math.round(options.semitones) !== 0 || Math.abs(options.speedPercent - 100) > 0.01;
  const dspWeight = options.format === 'wav' ? 0.95 : needsDsp ? 0.45 : 0.1;

  const pcm = await renderProcessedPcm({
    left: options.left,
    right: options.right,
    sampleRate: options.sampleRate,
    startSec: options.startSec,
    endSec: options.endSec,
    semitones: options.semitones,
    speedPercent: options.speedPercent,
    onProgress: (p) => options.onProgress?.(Math.round(p * dspWeight)),
  });

  if (options.format === 'mp3') {
    const mp3Bytes = await encodeStereoMp3Bytes(pcm.left, pcm.right, pcm.sampleRate, (p) =>
      options.onProgress?.(Math.round(dspWeight * 100 + p * (1 - dspWeight)))
    );
    const out = new Uint8Array(mp3Bytes.byteLength);
    out.set(mp3Bytes);
    return new Blob([out.buffer], { type: 'audio/mpeg' });
  }

  if (options.format === 'flac') {
    const flacBytes = await encodeStereoFlacBytes(pcm.left, pcm.right, pcm.sampleRate, (p) =>
      options.onProgress?.(Math.round(dspWeight * 100 + p * (1 - dspWeight)))
    );
    const out = new Uint8Array(flacBytes.byteLength);
    out.set(flacBytes);
    return new Blob([out.buffer], { type: 'audio/flac' });
  }

  const wavBuf = encodeStereoWavBuffer(pcm.left, pcm.right, pcm.sampleRate);
  options.onProgress?.(100);
  return new Blob([wavBuf], { type: 'audio/wav' });
}
