// MAGI
// IndexedDB の小さな KV ラッパー。初回だけ重く、2回目からはキャッシュから即描画する。
// IndexedDB が使えない環境（プライベートモード等）ではメモリだけで動く。
const DB_NAME = 'tsudoi';
const VERSION = 1;
export const STORES = ['docs', 'pubs', 'profiles', 'engagement', 'ages', 'meta'] as const;
export type StoreName = (typeof STORES)[number];

let dbp: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  if (!dbp) {
    dbp = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    });
  }
  return dbp;
}

function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) return resolve(undefined);
        const t = db.transaction(store, mode);
        const req = fn(t.objectStore(store));
        t.oncomplete = () => resolve(req ? (req.result as T) : undefined);
        t.onerror = () => resolve(undefined);
        t.onabort = () => resolve(undefined);
      }),
  );
}

export async function getAll<T>(store: StoreName): Promise<Map<string, T>> {
  const m = new Map<string, T>();
  const db = await open();
  if (!db) return m;
  await new Promise<void>((resolve) => {
    const req = db.transaction(store, 'readonly').objectStore(store).openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return resolve();
      m.set(String(c.key), c.value as T);
      c.continue();
    };
    req.onerror = () => resolve();
  });
  return m;
}

export const get = <T>(store: StoreName, key: string) => tx<T>(store, 'readonly', (s) => s.get(key) as IDBRequest<T>);

export async function putMany<T>(store: StoreName, entries: [string, T][]): Promise<void> {
  if (entries.length === 0) return;
  await tx(store, 'readwrite', (s) => {
    for (const [k, v] of entries) s.put($snapshot(v), k);
  });
}

export async function delMany(store: StoreName, keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await tx(store, 'readwrite', (s) => {
    for (const k of keys) s.delete(k);
  });
}

export async function clearAll(): Promise<void> {
  for (const s of STORES) await tx(s, 'readwrite', (st) => st.clear());
  localStorage.removeItem('tsudoi:jetstream-cursor');
}

/** Svelte の proxy を構造化複製できる素のオブジェクトにする */
function $snapshot<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
// /MAGI
