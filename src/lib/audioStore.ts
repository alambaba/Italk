import type {AudioTake} from '../types';

const DB_NAME = 'vocalstudio_takes_db';
const STORE_NAME = 'takes';
const MAX_STORED_TAKES = 25;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, {keyPath: 'id'});
        store.createIndex('createdAt', 'createdAt', {unique: false});
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadSavedTakes(): Promise<AudioTake[]> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();
      request.onsuccess = () => {
        const items = (request.result as AudioTake[]) || [];
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      request.onerror = () => reject(request.error);
    });
  } catch {
    return [];
  }
}

export async function saveTake(take: AudioTake): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(take);

      const getAllReq = store.getAll();
      getAllReq.onsuccess = () => {
        const all = (getAllReq.result as AudioTake[]) || [];
        if (all.length > MAX_STORED_TAKES) {
          all.sort((a, b) => b.createdAt - a.createdAt);
          const stale = all.slice(MAX_STORED_TAKES);
          for (const item of stale) {
            store.delete(item.id);
          }
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function removeTake(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore errors
  }
}

export async function analyzeAudioBlob(
  blob: Blob,
  barCount = 96,
): Promise<{durationSeconds: number; peaks: number[]}> {
  const fallbackPeaks = Array.from({length: barCount}, (_, i) => {
    const wave = Math.sin(i * 0.35) * 0.3 + Math.cos(i * 0.17) * 0.25 + 0.45;
    return Math.min(1, Math.max(0.15, wave));
  });

  try {
    const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) {
      return {durationSeconds: 0, peaks: fallbackPeaks};
    }
    const ctx = new AudioCtx();
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const channelData = audioBuffer.getChannelData(0);
    const blockSize = Math.max(1, Math.floor(channelData.length / barCount));
    const peaks: number[] = [];

    let maxPeak = 0;
    for (let i = 0; i < barCount; i++) {
      const start = i * blockSize;
      const end = Math.min(channelData.length, start + blockSize);
      let sum = 0;
      for (let j = start; j < end; j++) {
        const sample = Math.abs(channelData[j]);
        if (sample > sum) sum = sample;
      }
      if (sum > maxPeak) maxPeak = sum;
      peaks.push(sum);
    }

    await ctx.close();

    const normalized = peaks.map((p) => {
      const val = maxPeak > 0 ? p / maxPeak : 0.2;
      return Math.max(0.08, Math.min(1, val));
    });

    return {
      durationSeconds: audioBuffer.duration,
      peaks: normalized,
    };
  } catch {
    return {durationSeconds: 0, peaks: fallbackPeaks};
  }
}
