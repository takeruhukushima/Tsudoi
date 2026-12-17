// MAGI
/** fetch + JSON。タイムアウトと簡単な同時実行制限つき */
export async function getJson<T>(url: string, { timeoutMs = 15000, signal }: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  signal?.addEventListener('abort', () => ctl.abort(), { once: true });
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { accept: 'application/json' } });
    if (!res.ok) throw new HttpError(res.status, url);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export class HttpError extends Error {
  constructor(public status: number, public url: string) {
    super(`HTTP ${status} ${url}`);
  }
}

/** 並列数を絞って配列を処理する */
export async function pool<T, R>(items: T[], n: number, fn: (item: T) => Promise<R>): Promise<(R | undefined)[]> {
  const out: (R | undefined)[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try {
        out[idx] = await fn(items[idx]);
      } catch (e) {
        console.warn('[tsudoi]', e);
      }
    }
  });
  await Promise.all(workers);
  return out;
}
// /MAGI
