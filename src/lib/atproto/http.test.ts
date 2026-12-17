// MAGI
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getJson, HttpError } from './http';
import { fetchSeeds } from './seeds';

afterEach(() => vi.unstubAllGlobals());

describe('seeds.json の取得', () => {
  it('GitHub Pages の max-age=600 のコピーを使わず再検証する（URL は変えない）', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ version: 1, updatedAt: '', cursor: 0, docs: [] })));
    vi.stubGlobal('fetch', fetch);
    await fetchSeeds();
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.cache).toBe('no-cache');
    expect(url).toBe('./data/seeds.json');
  });

  it('取れなければ null（呼び出し側は何も消さない）', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    expect(await fetchSeeds()).toBeNull();
  });
});

describe('XRPC エラー', () => {
  it('「無い」(RecordNotFound) と「読めなかった」を区別できる', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'RecordNotFound', message: 'x' }), { status: 400 })));
    await expect(getJson('https://pds/x')).rejects.toMatchObject({ status: 400, error: 'RecordNotFound' });
    vi.stubGlobal('fetch', vi.fn(async () => new Response('bad gateway', { status: 502 })));
    const e = (await getJson('https://pds/x').catch((x: unknown) => x)) as HttpError;
    expect(e).toBeInstanceOf(HttpError);
    expect(e.error).toBeUndefined();
  });
});
// /MAGI
