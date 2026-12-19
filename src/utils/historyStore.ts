import type { AtisHistoryEntry } from '../types/atis';

const HISTORY_META_KEY = 'atis_history_meta_v1';
const DB_NAME = 'atis_history_db_v1';
const STORE_NAME = 'audio_blobs';
const MAX_HISTORY_ITEMS = 30;

export type HistoryFileKind = 'wav' | 'pdf';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openHistoryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

function makeBlobKey(id: string, kind: HistoryFileKind): string {
  return `${kind}:${id}`;
}

export function loadHistoryMetadata(): AtisHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AtisHistoryEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.datisText === 'string' &&
        typeof item.spokenText === 'string'
    );
  } catch {
    return [];
  }
}

export function saveHistoryMetadata(entries: AtisHistoryEntry[]): void {
  try {
    window.localStorage.setItem(
      HISTORY_META_KEY,
      JSON.stringify(entries.slice(0, MAX_HISTORY_ITEMS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function putHistoryFileBlob(
  id: string,
  kind: HistoryFileKind,
  blob: Blob
): Promise<boolean> {
  const db = await openHistoryDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, makeBlobKey(id, kind));
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function getHistoryFileBlob(
  id: string,
  kind: HistoryFileKind
): Promise<Blob | null> {
  const db = await openHistoryDb();
  if (!db) return null;

  const readByKey = (key: string) =>
    new Promise<Blob | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => {
          const result = req.result;
          resolve(result instanceof Blob ? result : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });

  const direct = await readByKey(makeBlobKey(id, kind));
  if (direct) return direct;
  // Backward compatibility for WAV entries saved before PDF support
  if (kind === 'wav') {
    return readByKey(id);
  }
  return null;
}

export async function deleteHistoryEntryBlobs(id: string): Promise<void> {
  const db = await openHistoryDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      store.delete(makeBlobKey(id, 'wav'));
      store.delete(makeBlobKey(id, 'pdf'));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearHistoryBlobs(): Promise<void> {
  const db = await openHistoryDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export const HISTORY_MAX_ITEMS = MAX_HISTORY_ITEMS;
