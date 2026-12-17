// MAGI
import { getJson } from './http';
import { resolvePds } from './identity';

export interface RepoRecord<T> {
  uri: string;
  cid: string;
  value: T;
}

/** 著者の PDS から collection を listRecords（新しい順、ページ上限つき） */
export async function listRecords<T>(did: string, collection: string, maxPages = 5, signal?: AbortSignal): Promise<{ records: RepoRecord<T>[]; complete: boolean }> {
  const pds = await resolvePds(did);
  const records: RepoRecord<T>[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const q = new URLSearchParams({ repo: did, collection, limit: '100' });
    if (cursor) q.set('cursor', cursor);
    const r = await getJson<{ records: RepoRecord<T>[]; cursor?: string }>(`${pds}/xrpc/com.atproto.repo.listRecords?${q}`, { signal });
    records.push(...r.records);
    if (!r.cursor || r.records.length === 0) return { records, complete: true };
    cursor = r.cursor;
  }
  return { records, complete: false };
}

export async function getRecord<T>(did: string, collection: string, rkey: string): Promise<RepoRecord<T>> {
  const pds = await resolvePds(did);
  const q = new URLSearchParams({ repo: did, collection, rkey });
  return getJson<RepoRecord<T>>(`${pds}/xrpc/com.atproto.repo.getRecord?${q}`);
}
// /MAGI
