// MAGI
// IndexedDB が返ってこないブラウザ（旧版の DB を開いたタブがあると blocked も success も来ない等）で、
// キャッシュ読み込みが永久に止まらないことを確かめる
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
});

/** 何のイベントも発火しない open リクエスト。あとから success を起こせる */
function hangingIndexedDB() {
  const close = vi.fn();
  const req: Record<string, unknown> = {};
  const fakeDb = { close, objectStoreNames: { contains: () => true } };
  return {
    close,
    succeedLate() {
      req.result = fakeDb;
      (req.onsuccess as () => void)();
    },
    api: { open: () => req },
  };
}

describe('IndexedDB が開けないとき', () => {
  it('一定時間で諦めて空のキャッシュを返す（起動処理を止めない）', async () => {
    vi.useFakeTimers();
    const idbFake = hangingIndexedDB();
    vi.stubGlobal('indexedDB', idbFake.api);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { getAll, OPEN_TIMEOUT_MS } = await import('./idb');
    const p = getAll('docs');
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS);
    expect((await p).size).toBe(0);
  });

  it('諦めた後に開けた接続は使わずに閉じる（相手タブの更新を塞がない）', async () => {
    vi.useFakeTimers();
    const idbFake = hangingIndexedDB();
    vi.stubGlobal('indexedDB', idbFake.api);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { getAll, OPEN_TIMEOUT_MS } = await import('./idb');
    const p = getAll('docs');
    await vi.advanceTimersByTimeAsync(OPEN_TIMEOUT_MS);
    await p;
    idbFake.succeedLate();
    expect(idbFake.close).toHaveBeenCalled();
    expect((await getAll('docs')).size).toBe(0);
  });

  it('indexedDB.open が例外を投げても止まらない', async () => {
    vi.stubGlobal('indexedDB', { open: () => { throw new Error('SecurityError'); } });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { getAll } = await import('./idb');
    expect((await getAll('docs')).size).toBe(0);
  });
});
// /MAGI
