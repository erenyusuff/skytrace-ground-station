import type { Telemetry } from './crsf';

export type SavedLog = {
  id: string;
  date: string;
  profile: string;
  protocol: string;
  samples: Telemetry[];
  durationSeconds: number;
};

const DB_NAME = 'skytrace-local-data';
const STORE_NAME = 'telemetry-logs';
let database: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  if (!('indexedDB' in globalThis)) return Promise.reject(new Error('Local database storage is unavailable in this browser.'));
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open local log storage.'));
  });
  return database;
}

export async function loadLogs(): Promise<SavedLog[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve((request.result as SavedLog[]).sort((a, b) => b.date.localeCompare(a.date)));
    request.onerror = () => reject(request.error ?? new Error('Could not read local telemetry logs.'));
  });
}

export async function saveLog(log: SavedLog): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).put(log);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Could not save telemetry log.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('Telemetry log save was cancelled.'));
  });
  const logs = await loadLogs();
  if (logs.length > 10) await Promise.all(logs.slice(10).map(({ id }) => deleteLog(id)));
}

export async function deleteLog(id: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Could not delete telemetry log.'));
  });
}
