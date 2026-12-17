// MAGI
import { ENDPOINTS } from '../../config/site';
import { getJson } from './http';

/** relay の collection 索引から、その collection を持つ repo（DID）を列挙する */
export async function listReposByCollection(collection: string, maxPages = 1, limit = 500): Promise<string[]> {
  const dids: string[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < maxPages; i++) {
    const q = new URLSearchParams({ collection, limit: String(limit) });
    if (cursor) q.set('cursor', cursor);
    const r = await getJson<{ repos: { did: string }[]; cursor?: string }>(`${ENDPOINTS.relay}/xrpc/com.atproto.sync.listReposByCollection?${q}`);
    dids.push(...r.repos.map((x) => x.did));
    if (!r.cursor) break;
    cursor = r.cursor;
  }
  return dids;
}
// /MAGI
