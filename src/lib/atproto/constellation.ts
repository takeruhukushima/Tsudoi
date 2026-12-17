// MAGI
// Constellation（microcosm）の backlinks 集計。記事・publication への被リンクを公開 API で数える。
import { ENDPOINTS } from '../../config/site';
import { getJson } from './http';
import { COLLECTIONS } from './uri';

type LinksAll = { links: Record<string, Record<string, { records: number; distinct_dids: number }>> };

export async function linksAll(target: string): Promise<LinksAll['links']> {
  const r = await getJson<LinksAll>(`${ENDPOINTS.constellation}/links/all?target=${encodeURIComponent(target)}`);
  return r.links ?? {};
}

/** ある collection からの被リンクを、パスを跨いで distinct DID の最大値で数える（同じ投稿の facet と embed を二重計上しない近似） */
export function maxDistinct(links: LinksAll['links'], collection: string): number {
  const byPath = links[collection];
  if (!byPath) return 0;
  return Math.max(0, ...Object.values(byPath).map((v) => v.distinct_dids));
}

export async function distinctDids(target: string, collection: string, path: string, max: number): Promise<{ total: number; dids: string[] }> {
  const dids: string[] = [];
  let cursor: string | undefined;
  let total = 0;
  while (dids.length < max) {
    const q = new URLSearchParams({ target, collection, path, limit: '100' });
    if (cursor) q.set('cursor', cursor);
    const r = await getJson<{ total: number; linking_dids: string[]; cursor?: string | null }>(`${ENDPOINTS.constellation}/links/distinct-dids?${q}`);
    total = r.total;
    dids.push(...r.linking_dids);
    if (!r.cursor || r.linking_dids.length === 0) break;
    cursor = r.cursor;
  }
  return { total, dids: dids.slice(0, max) };
}

export interface RawEngagement {
  recommends: number;
  recommenders: string[];
  mentions: number;
  reads: number;
}

/** 記事の at-uri と canonical URL の両方から被リンクを集める */
export async function documentEngagement(docUri: string, canonicalUrl: string | undefined, maxRecommenders: number): Promise<RawEngagement> {
  const [byUri, byUrl] = await Promise.all([linksAll(docUri), canonicalUrl ? linksAll(canonicalUrl).catch(() => ({})) : Promise.resolve({})]);
  const recommends = maxDistinct(byUri, COLLECTIONS.recommend);
  const recommenders = recommends > 0 ? (await distinctDids(docUri, COLLECTIONS.recommend, '.document', maxRecommenders)).dids : [];
  const mentions = maxDistinct(byUri, 'app.bsky.feed.post') + maxDistinct(byUrl, 'app.bsky.feed.post');
  const reads = maxDistinct(byUri, 'app.standard-reader.read');
  return { recommends, recommenders, mentions, reads };
}

export async function publicationSubscriptions(pubUri: string): Promise<number> {
  const links = await linksAll(pubUri);
  return maxDistinct(links, COLLECTIONS.subscription);
}
// /MAGI
