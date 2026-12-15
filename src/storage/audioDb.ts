export interface StoredAudioRecord {
  blob: Blob;
  fileName: string;
  size: number;
  updatedAt: number;
}

const DB_NAME = 'instrument_practice_audio_db';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';
const LATEST_KEY = 'latest';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveAudioTrack(
  blob: Blob,
  fileName: string
): Promise<{ saved: boolean; error?: string }> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredAudioRecord = {
        blob,
        fileName,
        size: blob.size,
        updatedAt: Date.now(),
      };
      const req = store.put(record, LATEST_KEY);
      req.onerror = () => {
        const err = req.error;
        if (err && err.name === 'QuotaExceededError') {
          resolve({
            saved: false,
            error: '裝置儲存空間不足，已載入至記憶體播放，但重新整理後不會保留此音檔。',
          });
        } else {
          resolve({ saved: false, error: '音檔暫存失敗，本次僅於記憶體中播放。' });
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve({ saved: true });
      };
      tx.onabort = () => {
        db.close();
        const err = tx.error;
        if (err && err.name === 'QuotaExceededError') {
          resolve({
            saved: false,
            error: '裝置儲存空間不足，已載入至記憶體播放，但重新整理後不會保留此音檔。',
          });
        } else {
          resolve({ saved: false, error: '音檔暫存中止，本次僅於記憶體中播放。' });
        }
      };
    });
  } catch {
    return { saved: false, error: '目前瀏覽器模式不支援本機暫存，僅於記憶體中播放。' };
  }
}

export async function loadAudioTrack(): Promise<StoredAudioRecord | null> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(LATEST_KEY);
      req.onsuccess = () => {
        const result = req.result as StoredAudioRecord | undefined;
        db.close();
        if (result && result.blob instanceof Blob && typeof result.fileName === 'string') {
          resolve(result);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function clearAudioTrack(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(LATEST_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}
