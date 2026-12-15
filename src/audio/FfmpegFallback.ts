/**
 * On-Demand single-threaded ffmpeg.wasm fallback decoder.
 * Does NOT require SharedArrayBuffer or COOP/COEP headers, so it works on GitHub Pages.
 * Only loaded when native AudioContext.decodeAudioData() fails (e.g., WMA, APE, AVI).
 */

type FFmpegInstance = import('@ffmpeg/ffmpeg').FFmpeg;

let ffmpegInstance: FFmpegInstance | null = null;
let loadingPromise: Promise<FFmpegInstance> | null = null;

const CORE_CDN_BASE = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm';

async function getFFmpeg(onStatus?: (msg: string) => void): Promise<FFmpegInstance> {
  if (ffmpegInstance) return ffmpegInstance;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error(
        '此格式無法以瀏覽器原生解碼。目前處於離線狀態且尚未下載轉檔核心，請連線後再試，或改用 MP3 / WAV / M4A / FLAC 格式。'
      );
    }

    onStatus?.('正在按需載入轉檔核心 (ffmpeg.wasm)...');

    try {
      const [{ FFmpeg }, { toBlobURL }] = await Promise.all([
        import('@ffmpeg/ffmpeg'),
        import('@ffmpeg/util'),
      ]);

      const ffmpeg = new FFmpeg();
      const [coreURL, wasmURL] = await Promise.all([
        toBlobURL(`${CORE_CDN_BASE}/ffmpeg-core.js`, 'text/javascript'),
        toBlobURL(`${CORE_CDN_BASE}/ffmpeg-core.wasm`, 'application/wasm'),
      ]);

      await ffmpeg.load({ coreURL, wasmURL });
      ffmpegInstance = ffmpeg;
      return ffmpeg;
    } catch {
      loadingPromise = null;
      throw new Error(
        '無法載入備援轉檔核心（可能需要網路連線下載核心檔）。請確認網路連線，或改用 MP3 / WAV / M4A / OGG / FLAC 格式。'
      );
    }
  })();

  return loadingPromise;
}

export async function transcodeToWavArrayBuffer(
  blob: Blob,
  fileName: string,
  onStatus?: (msg: string) => void
): Promise<ArrayBuffer> {
  const ffmpeg = await getFFmpeg(onStatus);
  const { fetchFile } = await import('@ffmpeg/util');

  const extMatch = fileName.match(/\.([a-zA-Z0-9]+)$/);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'bin';
  const inputName = `input.${ext}`;
  const outputName = 'output.wav';

  onStatus?.('正在進行備援音訊轉檔...');
  try {
    await ffmpeg.writeFile(inputName, await fetchFile(blob));
    const exitCode = await ffmpeg.exec([
      '-i',
      inputName,
      '-vn',
      '-acodec',
      'pcm_s16le',
      '-ar',
      '44100',
      '-ac',
      '2',
      outputName,
    ]);

    if (exitCode !== 0) {
      throw new Error('轉檔失敗，檔案可能損毀或不支援。');
    }

    const data = await ffmpeg.readFile(outputName);
    if (!(data instanceof Uint8Array) || data.byteLength === 0) {
      throw new Error('轉檔輸出為空，請改用常見音訊格式。');
    }

    // Copy into standalone ArrayBuffer
    const out = new ArrayBuffer(data.byteLength);
    new Uint8Array(out).set(data);
    return out;
  } finally {
    await ffmpeg.deleteFile(inputName).catch(() => {});
    await ffmpeg.deleteFile(outputName).catch(() => {});
  }
}
