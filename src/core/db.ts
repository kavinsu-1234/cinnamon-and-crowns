// Small key-value store on IndexedDB for saves and settings.
const memory = new Map<string, unknown>();
let failed = false;
const opened: Promise<IDBDatabase | null> = new Promise(resolve => {
  try {
    const r = indexedDB.open('cinnamon-and-crowns', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { failed = true; resolve(null); };
  } catch { failed = true; resolve(null); }
});
/** True when the browser refuses storage (e.g. private mode); progress then lasts only for this tab. */
export const storageFailed = () => failed;

async function run<R>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<R>): Promise<R | undefined> {
  const db = await opened;
  if (!db) return undefined;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('kv', mode), req = fn(tx.objectStore('kv'));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
export async function dbGet<V>(key: string): Promise<V | undefined> {
  return (await run<V>('readonly', s => s.get(key))) ?? (memory.get(key) as V | undefined);
}
export async function dbSet(key: string, value: unknown): Promise<void> {
  memory.set(key, value);
  await run('readwrite', s => s.put(value, key));
}
