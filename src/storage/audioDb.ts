export interface StoredAudioRecord {
  id: string;
  blob: Blob;
  fileName: string;
  size: number;
  updatedAt: number;
  abA?: number;
  abB?: number | null;
  abLoopEnabled?: boolean;
}

export interface AudioHistorySummary {
  id: string;
  fileName: string;
  size: number;
  updatedAt: number;
  abA?: number;
  abB?: number | null;
  abLoopEnabled?: boolean;
}

export const MAX_AUDIO_HISTORY = 5;

const DB_NAME = 'instrument_practice_audio_db';
const DB_VERSION = 2;
const LEGACY_STORE_NAME = 'tracks';
const HISTORY_STORE_NAME = 'audio_history';

function generateTrackId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `track_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function toSummary(rec: StoredAudioRecord): AudioHistorySummary {
  return {
    id: rec.id,
    fileName: rec.fileName,
    size: rec.size,
    updatedAt: rec.updatedAt,
    abA: rec.abA,
    abB: rec.abB,
    abLoopEnabled: rec.abLoopEnabled,
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(LEGACY_STORE_NAME)) {
        db.createObjectStore(LEGACY_STORE_NAME);
      }
      if (!db.objectStoreNames.contains(HISTORY_STORE_NAME)) {
        const store = db.createObjectStore(HISTORY_STORE_NAME, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function getAllRecords(db: IDBDatabase): Promise<StoredAudioRecord[]> {
  return new Promise((resolve) => {
    const tx = db.transaction(HISTORY_STORE_NAME, 'readonly');
    const store = tx.objectStore(HISTORY_STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as StoredAudioRecord[] | undefined) ?? [];
      const valid = items.filter(
        (r) => r && typeof r.id === 'string' && r.blob instanceof Blob && typeof r.fileName === 'string'
      );
      valid.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(valid);
    };
    req.onerror = () => resolve([]);
  });
}

/**
 * One-time migration from v1 single-track ('tracks' / 'latest') to v2 'audio_history' store.
 */
async function migrateLegacyTrackIfNeeded(db: IDBDatabase): Promise<void> {
  if (!db.objectStoreNames.contains(LEGACY_STORE_NAME)) return;
  try {
    const legacy = await new Promise<{ blob: Blob; fileName: string; size: number; updatedAt: number } | null>(
      (resolve) => {
        const tx = db.transaction(LEGACY_STORE_NAME, 'readonly');
        const req = tx.objectStore(LEGACY_STORE_NAME).get('latest');
        req.onsuccess = () => {
          const res = req.result;
          if (res && res.blob instanceof Blob && typeof res.fileName === 'string') {
            resolve(res);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      }
    );

    if (!legacy) return;

    const existing = await getAllRecords(db);
    if (existing.length === 0) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction([HISTORY_STORE_NAME, LEGACY_STORE_NAME], 'readwrite');
        tx.objectStore(HISTORY_STORE_NAME).put({
          id: generateTrackId(),
          blob: legacy.blob,
          fileName: legacy.fileName,
          size: legacy.size ?? legacy.blob.size,
          updatedAt: legacy.updatedAt ?? Date.now(),
        } satisfies StoredAudioRecord);
        tx.objectStore(LEGACY_STORE_NAME).delete('latest');
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } else {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(LEGACY_STORE_NAME, 'readwrite');
        tx.objectStore(LEGACY_STORE_NAME).delete('latest');
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  } catch {
    // Ignore migration errors
  }
}

export async function listAudioHistory(): Promise<AudioHistorySummary[]> {
  try {
    const db = await openDatabase();
    await migrateLegacyTrackIfNeeded(db);
    const records = await getAllRecords(db);
    db.close();
    return records.slice(0, MAX_AUDIO_HISTORY).map(toSummary);
  } catch {
    return [];
  }
}

export async function loadLatestAudioTrack(): Promise<StoredAudioRecord | null> {
  try {
    const db = await openDatabase();
    await migrateLegacyTrackIfNeeded(db);
    const records = await getAllRecords(db);
    db.close();
    return records[0] ?? null;
  } catch {
    return null;
  }
}

export async function loadAudioTrackById(id: string): Promise<StoredAudioRecord | null> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve) => {
      const tx = db.transaction(HISTORY_STORE_NAME, 'readonly');
      const req = tx.objectStore(HISTORY_STORE_NAME).get(id);
      req.onsuccess = () => {
        const res = req.result as StoredAudioRecord | undefined;
        db.close();
        if (res && res.blob instanceof Blob) {
          resolve(res);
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

export async function saveAudioTrack(
  blob: Blob,
  fileName: string,
  abState?: { abA?: number; abB?: number | null; abLoopEnabled?: boolean }
): Promise<{ saved: boolean; id: string; history: AudioHistorySummary[]; error?: string }> {
  const fallbackId = generateTrackId();
  try {
    const db = await openDatabase();
    await migrateLegacyTrackIfNeeded(db);
    let existing = await getAllRecords(db);

    // Deduplicate if same filename & size already exists
    const dup = existing.find((r) => r.fileName === fileName && r.size === blob.size);
    const targetId = dup ? dup.id : fallbackId;
    const record: StoredAudioRecord = {
      id: targetId,
      blob,
      fileName,
      size: blob.size,
      updatedAt: Date.now(),
      abA: abState?.abA ?? dup?.abA ?? 0,
      abB: abState?.abB !== undefined ? abState.abB : (dup?.abB ?? null),
      abLoopEnabled: abState?.abLoopEnabled ?? dup?.abLoopEnabled ?? false,
    };

    // Determine tracks to prune to keep strictly <= MAX_AUDIO_HISTORY
    const others = existing.filter((r) => r.id !== targetId);
    const idsToPrune = others.slice(MAX_AUDIO_HISTORY - 1).map((r) => r.id);

    const tryWrite = (pruneIds: string[]): Promise<{ ok: boolean; quotaError: boolean }> =>
      new Promise((resolve) => {
        const tx = db.transaction(HISTORY_STORE_NAME, 'readwrite');
        const store = tx.objectStore(HISTORY_STORE_NAME);
        for (const oldId of pruneIds) {
          store.delete(oldId);
        }
        store.put(record);
        tx.oncomplete = () => resolve({ ok: true, quotaError: false });
        tx.onerror = () =>
          resolve({ ok: false, quotaError: tx.error?.name === 'QuotaExceededError' });
        tx.onabort = () =>
          resolve({ ok: false, quotaError: tx.error?.name === 'QuotaExceededError' });
      });

    let result = await tryWrite(idsToPrune);

    // If quota exceeded, progressively evict oldest history tracks to make room
    if (!result.ok && result.quotaError && others.length > 0) {
      const allOldestFirst = [...others].reverse();
      const extraPrune = new Set(idsToPrune);
      for (const candidate of allOldestFirst) {
        extraPrune.add(candidate.id);
        result = await tryWrite(Array.from(extraPrune));
        if (result.ok) break;
      }
    }

    const updatedRecords = await getAllRecords(db);
    db.close();

    if (result.ok) {
      return {
        saved: true,
        id: targetId,
        history: updatedRecords.slice(0, MAX_AUDIO_HISTORY).map(toSummary),
      };
    }

    return {
      saved: false,
      id: targetId,
      history: updatedRecords.slice(0, MAX_AUDIO_HISTORY).map(toSummary),
      error: result.quotaError
        ? '裝置儲存空間不足，已載入至記憶體播放，但未能存入歷史紀錄。'
        : '音檔暫存失敗，本次僅於記憶體中播放。',
    };
  } catch {
    return {
      saved: false,
      id: fallbackId,
      history: [],
      error: '目前瀏覽器模式不支援本機暫存，僅於記憶體中播放。',
    };
  }
}

export async function updateTrackMetadata(
  id: string,
  patch: { updatedAt?: number; abA?: number; abB?: number | null; abLoopEnabled?: boolean }
): Promise<AudioHistorySummary[]> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(HISTORY_STORE_NAME, 'readwrite');
      const store = tx.objectStore(HISTORY_STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const rec = getReq.result as StoredAudioRecord | undefined;
        if (rec) {
          store.put({
            ...rec,
            ...(patch.updatedAt !== undefined ? { updatedAt: patch.updatedAt } : {}),
            ...(patch.abA !== undefined ? { abA: patch.abA } : {}),
            ...(patch.abB !== undefined ? { abB: patch.abB } : {}),
            ...(patch.abLoopEnabled !== undefined ? { abLoopEnabled: patch.abLoopEnabled } : {}),
          });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    const records = await getAllRecords(db);
    db.close();
    return records.slice(0, MAX_AUDIO_HISTORY).map(toSummary);
  } catch {
    return [];
  }
}

export async function deleteAudioTrack(id: string): Promise<AudioHistorySummary[]> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(HISTORY_STORE_NAME, 'readwrite');
      tx.objectStore(HISTORY_STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    const records = await getAllRecords(db);
    db.close();
    return records.slice(0, MAX_AUDIO_HISTORY).map(toSummary);
  } catch {
    return [];
  }
}

export async function clearAllAudioTracks(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const stores = [HISTORY_STORE_NAME];
      if (db.objectStoreNames.contains(LEGACY_STORE_NAME)) {
        stores.push(LEGACY_STORE_NAME);
      }
      const tx = db.transaction(stores, 'readwrite');
      tx.objectStore(HISTORY_STORE_NAME).clear();
      if (db.objectStoreNames.contains(LEGACY_STORE_NAME)) {
        tx.objectStore(LEGACY_STORE_NAME).clear();
      }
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
