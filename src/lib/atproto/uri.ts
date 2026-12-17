// MAGI
export interface AtUri {
  did: string;
  collection: string;
  rkey: string;
}

export function parseAtUri(uri: string): AtUri | null {
  const m = /^at:\/\/([^/]+)\/([^/]+)\/([^/?#]+)$/.exec(uri);
  if (!m) return null;
  return { did: m[1], collection: m[2], rkey: m[3] };
}

export const atUri = (did: string, collection: string, rkey: string) => `at://${did}/${collection}/${rkey}`;

export const COLLECTIONS = {
  document: 'site.standard.document',
  publication: 'site.standard.publication',
  recommend: 'site.standard.graph.recommend',
  subscription: 'site.standard.graph.subscription',
  follow: 'app.bsky.graph.follow',
} as const;
// /MAGI
