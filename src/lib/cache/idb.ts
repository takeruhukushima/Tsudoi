// MAGI
// IndexedDB の小さな KV ラッパー。初回だけ重く、2回目からはキャッシュから即描画する。
// IndexedDB が使えない環境（プライベートモード等）ではメモリだけで動く。
const DB_NAME = 'tsudoi';
const VERSION = 2;
// discovery: 一度見つけた Tsudoi 記事の URI → 著者 DID。表示用キャッシュ（docs）とは別に持つ「発見の記録」。
// docs が形式変更で捨てられても、キャッシュを消しても、seed が遅れていても、ここから著者 PDS を確認しにいける。
// 中身は URI だけで、表示するかどうかは毎回 PDS の現在値で決めるので、残しておいて害はない
export const STORES = ['docs', 'pubs', 'profiles', 'engagement', 'ages', 'meta', 'discovery'] as const;
export type StoreName = (typeof STORES)[number];

let dbp: Promise<IDBDatabase | null> | null = null;
let db: IDBDatabase | null = null;

/**
 * DB を開けるまで待つ上限。ブラウザによっては、旧版の DB を開いたままのタブがあると
 * blocked も success も来ずに open が返らない。待ち続けると起動処理（とライブ購読）まで止まるので、諦めてメモリだけで動く
 */
export const OPEN_TIMEOUT_MS = 3000;

function open(): Promise<IDBDatabase | null> {
  if (!dbp) {
    dbp = new Promise((resolve) => {
      let settled = false;
      const done = (v: IDBDatabase | null, why?: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (why) console.warn(`[tsudoi] IndexedDB を使わずメモリだけで動きます: ${why}`);
        resolve(v);
      };
      const timer = setTimeout(() => done(null, `${OPEN_TIMEOUT_MS}ms 待っても開けませんでした（別タブが古い版の DB を開いている可能性）`), OPEN_TIMEOUT_MS);
      if (typeof indexedDB === 'undefined') return done(null);
      let req: IDBOpenDBRequest;
      try {
        req = indexedDB.open(DB_NAME, VERSION);
      } catch (e) {
        return done(null, String(e));
      }
      req.onupgradeneeded = () => {
        for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
      };
      req.onsuccess = () => {
        const opened = req.result;
        // 新しい版のタブが DB を上げようとしたら、こちらは接続を譲る（古いタブが新しいタブを塞がない）。以後はメモリだけで動く
        opened.onversionchange = () => {
          opened.close();
          if (db === opened) db = null;
        };
        // 待ちきれずにメモリ動作へ切り替えた後に開けた接続は、使わずに閉じる（相手の更新を塞がない）
        if (settled) return opened.close();
        db = opened;
        done(opened);
      };
      req.onerror = () => done(null, String(req.error));
      req.onblocked = () => done(null, '別タブが古い版の DB を開いています');
    });
  }
  // 譲って閉じた後は使わない
  return dbp.then((d) => (d && d === db ? d : null));
}

function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) return resolve(undefined);
        let t: IDBTransaction;
        let req: IDBRequest<T> | void;
        try {
          t = db.transaction(store, mode);
          req = fn(t.objectStore(store));
        } catch (e) {
          // 接続が閉じられた・ストアが無い等。キャッシュは無くても動くので、失敗は握って先へ進む
          console.warn('[tsudoi] IndexedDB', e);
          return resolve(undefined);
        }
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
    let req: IDBRequest<IDBCursorWithValue | null>;
    try {
      req = db.transaction(store, 'readonly').objectStore(store).openCursor();
    } catch (e) {
      console.warn('[tsudoi] IndexedDB', e);
      return resolve();
    }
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

/** 「キャッシュを消す」。発見の記録（discovery）は残す：消すと seed 反映まで記事を見つけ直せなくなる */
export async function clearAll(): Promise<void> {
  for (const s of STORES) if (s !== 'discovery') await tx(s, 'readwrite', (st) => st.clear());
  localStorage.removeItem('tsudoi:jetstream-cursor');
}

/** ストアが使う永続化の口。テストではメモリ実装に差し替える */
export interface KV {
  getAll<T>(store: StoreName): Promise<Map<string, T>>;
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  putMany<T>(store: StoreName, entries: [string, T][]): Promise<void>;
  delMany(store: StoreName, keys: string[]): Promise<void>;
  clearAll(): Promise<void>;
}

export const idb: KV = { getAll, get, putMany, delMany, clearAll };

/** Svelte の proxy を構造化複製できる素のオブジェクトにする */
function $snapshot<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
// /MAGI
