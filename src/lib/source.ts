// MAGI
// データ取得層のインターフェース。MVP はブラウザが AT Protocol を直接読む BrowserSource。
// 検索の網羅性・削除の即時反映・集計の重さが問題になったら、同じインターフェースで
// Worker（Void/D1）版の AppView API を読む実装に差し替える。
import { LIMITS } from '../config/site';
import { documentEngagement, publicationSubscriptions, type RawEngagement } from './atproto/constellation';
import { fetchAccountCreatedAt } from './atproto/identity';
import { subscribe, type CommitEvent, type JetstreamHandle } from './atproto/jetstream';
import { getRecord, listRecords } from './atproto/pds';
import { fetchProfiles } from './atproto/profiles';
import { listReposByCollection } from './atproto/relay';
import { fetchSeeds, type SeedsFile } from './atproto/seeds';
import { COLLECTIONS, parseAtUri } from './atproto/uri';
import { isOptedIn, isValidDocumentRecord, toDoc } from './domain/normalize';
import type { Doc, Profile, Publication, StandardDocumentRecord, StandardPublicationRecord } from './types';

export interface AuthorDocs {
  /** Tsudoi タグ付きで有効な記事 */
  docs: Doc[];
  /** listRecords で見えた最古の rkey（未完了時、これより新しい範囲だけ削除判定に使える） */
  oldestRkey?: string;
  complete: boolean;
}

export interface DataSource {
  seeds(): Promise<SeedsFile | null>;
  authorDocs(did: string): Promise<AuthorDocs>;
  publication(uri: string): Promise<Publication | null>;
  profiles(dids: string[]): Promise<Profile[]>;
  engagement(docUri: string, canonicalUrl: string | undefined): Promise<RawEngagement>;
  subscriptions(pubUri: string): Promise<number>;
  accountCreatedAt(did: string): Promise<string | undefined>;
  follows(did: string): Promise<string[]>;
  subscribedPublications(did: string): Promise<string[]>;
  reposWithDocuments(maxPages: number): Promise<string[]>;
  live(onCommit: (e: CommitEvent) => void, onStatus: (s: 'connecting' | 'live' | 'closed') => void): JetstreamHandle;
}

export class BrowserSource implements DataSource {
  seeds = fetchSeeds;

  async authorDocs(did: string): Promise<AuthorDocs> {
    const { records, complete } = await listRecords<StandardDocumentRecord>(did, COLLECTIONS.document, LIMITS.authorPages);
    const docs: Doc[] = [];
    for (const r of records) {
      if (!isValidDocumentRecord(r.value) || !isOptedIn(r.value)) continue;
      const d = toDoc(r.uri, r.cid, r.value);
      if (d) docs.push(d);
    }
    const last = records.at(-1);
    return { docs, complete, oldestRkey: last ? parseAtUri(last.uri)?.rkey : undefined };
  }

  async publication(uri: string): Promise<Publication | null> {
    const p = parseAtUri(uri);
    if (!p) return null;
    const r = await getRecord<StandardPublicationRecord>(p.did, p.collection, p.rkey);
    if (typeof r.value?.url !== 'string') return null;
    return { uri, did: p.did, url: r.value.url, name: r.value.name ?? r.value.url, description: r.value.description, fetchedAt: Date.now() };
  }

  profiles = fetchProfiles;
  engagement = (docUri: string, url: string | undefined) => documentEngagement(docUri, url, LIMITS.recommendersPerDoc);
  subscriptions = publicationSubscriptions;
  accountCreatedAt = fetchAccountCreatedAt;

  async follows(did: string): Promise<string[]> {
    const { records } = await listRecords<{ subject: string }>(did, COLLECTIONS.follow, Math.ceil(LIMITS.follows / 100));
    return records.map((r) => r.value.subject).filter((s) => typeof s === 'string');
  }

  async subscribedPublications(did: string): Promise<string[]> {
    const { records } = await listRecords<{ publication: string }>(did, COLLECTIONS.subscription, 5);
    return records.map((r) => r.value.publication).filter((s) => typeof s === 'string');
  }

  reposWithDocuments = (maxPages: number) => listReposByCollection(COLLECTIONS.document, maxPages, 2000);
  live = subscribe;
}
// /MAGI
