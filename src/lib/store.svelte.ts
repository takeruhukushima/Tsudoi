// MAGI
// アプリ状態とデータの流れ。
// 1) IndexedDB のキャッシュで即描画 → 2) seed・許可リスト・既知の著者から著者集合を作る →
// 3) 著者ごとに PDS を listRecords（Tsudoi タグ付きだけ残す。消えた記事はここで消える）→
// 4) publication・プロフィール・被リンク（Constellation）を補う → 5) 開いている間は Jetstream でライブ反映
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { ALLOWLIST, LIMITS, TTL } from '../config/site';
import { clearAll, delMany, get, getAll, putMany } from './cache/idb';
import type { CommitEvent, JetstreamHandle } from './atproto/jetstream';
import { resolveHandle } from './atproto/identity';
import { pool } from './atproto/http';
import { COLLECTIONS, atUri, parseAtUri } from './atproto/uri';
import { canonicalUrl, verifyDocument, verifyPublication } from './domain/canonical';
import { isCurrentCachedDoc, isOptedIn, isValidDocumentRecord, toDoc } from './domain/normalize';
import { scoreAll, type Scored } from './domain/ranking';
import { BrowserSource, type DataSource } from './source';
import type { AccountAge, Doc, Engagement, Lens, Profile, Publication, Verification } from './types';

interface AuthorMeta {
  refreshedAt: number;
}

const stale = (t: number | undefined, ttl: number) => !t || Date.now() - t > ttl;

export class TsudoiStore {
  source: DataSource;
  docs = new SvelteMap<string, Doc>();
  pubs = new SvelteMap<string, Publication>();
  profiles = new SvelteMap<string, Profile>();
  engagement = new SvelteMap<string, Engagement>();
  ages = new SvelteMap<string, AccountAge>();
  verification = new SvelteMap<string, Verification>();
  pubSubs = new SvelteMap<string, number>();
  authors = new SvelteSet<string>();

  live = $state<'off' | 'connecting' | 'live' | 'closed'>('off');
  liveEvents = $state(0);
  status = $state<{ phase: string; done: number; total: number }>({ phase: '', done: 0, total: 0 });
  lens = $state<Lens>({ kind: 'global' });
  seedsInfo = $state<{ updatedAt: string; count: number } | null>(null);
  error = $state<string | null>(null);

  private authorMeta = new Map<string, AuthorMeta>();
  private liveHandle: JetstreamHandle | null = null;
  private started = false;

  constructor(source: DataSource = new BrowserSource()) {
    this.source = source;
  }

  /** ランキング用：エンゲージメントに publication の購読数を合成 */
  private get mergedEngagement(): Map<string, Engagement> {
    const m = new Map<string, Engagement>();
    for (const d of this.docs.values()) {
      const e = this.engagement.get(d.uri);
      const subs = d.pubUri ? (this.pubSubs.get(d.pubUri) ?? 0) : 0;
      if (e || subs) m.set(d.uri, { ...(e ?? { uri: d.uri, recommends: 0, recommenders: [], mentions: 0, reads: 0, fetchedAt: 0 }), subscriptions: subs });
    }
    return m;
  }

  scored: Scored[] = $derived.by(() =>
    scoreAll([...this.docs.values()], this.mergedEngagement, { ages: this.ages, knownAuthors: this.authors, lens: this.lens }),
  );

  canonical(doc: Doc): string | undefined {
    return canonicalUrl(doc, doc.pubUri ? this.pubs.get(doc.pubUri) : undefined);
  }

  author(did: string): Profile | undefined {
    return this.profiles.get(did);
  }

  // ---------------------------------------------------------------- 起動

  async start() {
    if (this.started) return;
    this.started = true;
    await this.loadCache();
    this.startLive();
    try {
      await this.refresh();
    } catch (e) {
      this.error = String(e);
    }
  }

  private async loadCache() {
    this.status = { phase: 'キャッシュを読み込み中', done: 0, total: 0 };
    const [docs, pubs, profiles, engagement, ages, meta] = await Promise.all([
      getAll<Doc>('docs'),
      getAll<Publication>('pubs'),
      getAll<Profile>('profiles'),
      getAll<Engagement>('engagement'),
      getAll<AccountAge>('ages'),
      getAll<unknown>('meta'),
    ]);
    // 今の形式でない記事（別のオプトインタグで拾った・旧形式の申告）は捨てて、その著者を取り直す
    const purged: string[] = [];
    const recheck = new Set<string>();
    for (const [k, v] of docs) {
      if (isCurrentCachedDoc(v)) this.docs.set(k, v);
      else {
        purged.push(k);
        recheck.add(v.did);
      }
    }
    if (purged.length) void delMany('docs', purged);
    for (const [k, v] of pubs) this.pubs.set(k, v);
    for (const [k, v] of profiles) this.profiles.set(k, v);
    for (const [k, v] of engagement) this.engagement.set(k, v);
    for (const [k, v] of ages) this.ages.set(k, v);
    for (const [k, v] of meta) {
      if (k.startsWith('author:')) {
        if (!recheck.has(k.slice(7))) this.authorMeta.set(k.slice(7), v as AuthorMeta);
      }
      else if (k.startsWith('pubsubs:')) this.pubSubs.set(k.slice(8), (v as { n: number }).n);
      else if (k.startsWith('verify:')) {
        const x = v as { v: Verification; at: number };
        if (!stale(x.at, TTL.verification)) this.verification.set(k.slice(7), x.v);
      } else if (k === 'lens') this.lens = v as Lens;
    }
    for (const d of this.docs.values()) this.authors.add(d.did);
  }

  // ---------------------------------------------------------------- 取得

  async refresh(force = false) {
    // seed（GitHub Actions 生成、URI のみ）
    this.status = { phase: 'seed を取得中', done: 0, total: 0 };
    const seeds = await this.source.seeds();
    const seedVerified = new Map<string, Verification>();
    if (seeds) {
      this.seedsInfo = { updatedAt: seeds.updatedAt, count: seeds.docs.length };
      for (const s of seeds.docs) {
        const p = parseAtUri(s.uri);
        if (p) this.authors.add(p.did);
        if (s.verified) seedVerified.set(s.uri, s.verified);
      }
    }
    for (const d of ALLOWLIST.dids) this.authors.add(d);
    for (const p of ALLOWLIST.publications) {
      const x = parseAtUri(p);
      if (x) this.authors.add(x.did);
    }
    if (this.lens.kind === 'me') for (const p of this.lens.subscribedPublications ?? []) {
      const x = parseAtUri(p);
      if (x) this.authors.add(x.did);
    }

    await this.refreshAuthors([...this.authors], force);
    for (const [uri, v] of seedVerified) if (this.docs.has(uri)) this.verification.set(uri, v);
    await this.fillPublications();
    await this.fillProfiles([...new Set([...this.docs.values()].map((d) => d.did))]);
    await this.fillEngagement(force);
    this.status = { phase: '', done: 0, total: 0 };
  }

  /** 著者ごとに PDS を listRecords。著者の記事一覧が正（削除・タグ外しはここで反映） */
  async refreshAuthors(dids: string[], force = false) {
    const targets = dids.filter((d) => force || stale(this.authorMeta.get(d)?.refreshedAt, TTL.author));
    this.status = { phase: '著者の記事を確認中', done: 0, total: targets.length };
    await pool(targets, LIMITS.concurrency, async (did) => {
      try {
        const res = await this.source.authorDocs(did);
        const keep = new Set(res.docs.map((d) => d.uri));
        const removed: string[] = [];
        for (const d of this.docs.values()) {
          if (d.did !== did || keep.has(d.uri)) continue;
          // listRecords が途中までなら、見えた範囲（rkey が oldest 以上）だけ削除判定する
          if (res.complete || (res.oldestRkey && d.rkey >= res.oldestRkey)) removed.push(d.uri);
        }
        for (const u of removed) this.docs.delete(u);
        for (const d of res.docs) this.docs.set(d.uri, d);
        const meta = { refreshedAt: Date.now() };
        this.authorMeta.set(did, meta);
        await Promise.all([delMany('docs', removed), putMany('docs', res.docs.map((d) => [d.uri, d])), putMany('meta', [[`author:${did}`, meta]])]);
        if (res.docs.length === 0) this.authors.delete(did);
      } finally {
        this.status = { ...this.status, done: this.status.done + 1 };
      }
    });
  }

  private async fillPublications() {
    const uris = [...new Set([...this.docs.values()].map((d) => d.pubUri).filter((u): u is string => !!u))].filter((u) =>
      stale(this.pubs.get(u)?.fetchedAt, TTL.publication),
    );
    this.status = { phase: 'publication を取得中', done: 0, total: uris.length };
    const got = await pool(uris, LIMITS.concurrency, async (u) => {
      const p = await this.source.publication(u);
      const n = await this.source.subscriptions(u).catch(() => 0);
      this.status = { ...this.status, done: this.status.done + 1 };
      return p ? { p, n } : undefined;
    });
    const entries: [string, Publication][] = [];
    const subs: [string, { n: number }][] = [];
    for (const g of got) {
      if (!g) continue;
      this.pubs.set(g.p.uri, g.p);
      this.pubSubs.set(g.p.uri, g.n);
      entries.push([g.p.uri, g.p]);
      subs.push([`pubsubs:${g.p.uri}`, { n: g.n }]);
    }
    await Promise.all([putMany('pubs', entries), putMany('meta', subs)]);
  }

  async fillProfiles(dids: string[]) {
    const need = dids.filter((d) => stale(this.profiles.get(d)?.fetchedAt, TTL.profile));
    if (need.length === 0) return;
    const got = await this.source.profiles(need);
    for (const p of got) this.profiles.set(p.did, p);
    // Bluesky にプロフィールが無い DID も、再取得を抑えるため空で記録する
    const missing = need.filter((d) => !got.some((p) => p.did === d)).map((did) => ({ did, fetchedAt: Date.now() }));
    for (const p of missing) this.profiles.set(p.did, p);
    await putMany('profiles', [...got, ...missing].map((p) => [p.did, p]));
  }

  /** 新しい順＋現在の上位から LIMITS.engagementTop 件の被リンクを取る */
  private async fillEngagement(force = false) {
    const byNew = [...this.docs.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    const byScore = [...this.scored].sort((a, b) => b.points - a.points).map((s) => s.doc);
    const pick = [...new Set([...byScore.slice(0, LIMITS.engagementTop / 2), ...byNew])].slice(0, LIMITS.engagementTop);
    const targets = pick.filter((d) => force || stale(this.engagement.get(d.uri)?.fetchedAt, TTL.engagement));
    this.status = { phase: '推薦・言及を集計中', done: 0, total: targets.length };
    const entries: [string, Engagement][] = [];
    await pool(targets, LIMITS.concurrency, async (d) => {
      const raw = await this.source.engagement(d.uri, this.canonical(d));
      const e: Engagement = { uri: d.uri, ...raw, subscriptions: 0, fetchedAt: Date.now() };
      this.engagement.set(d.uri, e);
      entries.push([d.uri, e]);
      this.status = { ...this.status, done: this.status.done + 1 };
    });
    await putMany('engagement', entries);
    await this.fillAges();
  }

  /** 推薦者のアカウント年齢（重み付け用） */
  private async fillAges() {
    const dids = new Set<string>();
    for (const e of this.engagement.values()) for (const r of e.recommenders) dids.add(r);
    const need = [...dids].filter((d) => stale(this.ages.get(d)?.fetchedAt, TTL.accountAge)).slice(0, 300);
    if (need.length === 0) return;
    this.status = { phase: '推薦者の重みを計算中', done: 0, total: need.length };
    const entries: [string, AccountAge][] = [];
    await pool(need, LIMITS.concurrency, async (did) => {
      const createdAt = await this.source.accountCreatedAt(did).catch(() => undefined);
      const a = { did, createdAt, fetchedAt: Date.now() };
      this.ages.set(did, a);
      entries.push([did, a]);
      this.status = { ...this.status, done: this.status.done + 1 };
    });
    await putMany('ages', entries);
  }

  /** 記事ページで個別に検証（seed 側の検証が無い場合）。CORS で読めなければ unknown */
  async verify(doc: Doc) {
    if (this.verification.has(doc.uri)) return;
    const url = this.canonical(doc);
    if (!url) return;
    let v = await verifyDocument(doc.uri, url);
    if (v === 'unknown' && doc.pubUri) {
      const pub = this.pubs.get(doc.pubUri);
      if (pub) v = await verifyPublication(pub);
    }
    this.verification.set(doc.uri, v);
    await putMany('meta', [[`verify:${doc.uri}`, { v, at: Date.now() }]]);
  }

  // ---------------------------------------------------------------- ライブ

  startLive() {
    if (this.liveHandle) return;
    this.liveHandle = this.source.live(
      (e) => this.onCommit(e),
      (s) => (this.live = s),
    );
  }

  stopLive() {
    this.liveHandle?.close();
    this.liveHandle = null;
    this.live = 'off';
  }

  private onCommit(e: CommitEvent) {
    const uri = atUri(e.did, e.collection, e.rkey);
    if (e.collection === COLLECTIONS.document) {
      if (e.operation === 'delete') {
        if (this.docs.delete(uri)) {
          this.liveEvents++;
          void delMany('docs', [uri]);
        }
        return;
      }
      const rec = e.record;
      if (!isValidDocumentRecord(rec)) return;
      if (!isOptedIn(rec)) {
        // タグを外した更新
        if (this.docs.delete(uri)) void delMany('docs', [uri]);
        return;
      }
      const d = toDoc(uri, e.cid, rec);
      if (!d) return;
      this.docs.set(uri, d);
      this.authors.add(d.did);
      this.liveEvents++;
      void putMany('docs', [[uri, d]]);
      void this.fillProfiles([d.did]);
      if (d.pubUri && !this.pubs.has(d.pubUri)) void this.fillPublications();
      return;
    }
    if (e.collection === COLLECTIONS.recommend) {
      const subject = (e.record as { document?: string } | undefined)?.document;
      if (e.operation !== 'create' || !subject || !this.docs.has(subject)) return;
      const cur = this.engagement.get(subject) ?? { uri: subject, recommends: 0, recommenders: [], subscriptions: 0, mentions: 0, reads: 0, fetchedAt: 0 };
      if (cur.recommenders.includes(e.did)) return;
      this.engagement.set(subject, { ...cur, recommends: cur.recommends + 1, recommenders: [...cur.recommenders, e.did] });
      this.liveEvents++;
      return;
    }
    if (e.collection === COLLECTIONS.subscription && e.operation === 'create') {
      const pub = (e.record as { publication?: string } | undefined)?.publication;
      if (pub && this.pubSubs.has(pub)) this.pubSubs.set(pub, (this.pubSubs.get(pub) ?? 0) + 1);
    }
  }

  // ---------------------------------------------------------------- レンズ

  async setLens(kind: Lens['kind'], handle?: string) {
    if (kind !== 'me') {
      this.lens = { kind };
      await putMany('meta', [['lens', this.lens]]);
      return;
    }
    if (!handle) return;
    this.status = { phase: 'レンズ（購読・フォロー）を取得中', done: 0, total: 0 };
    try {
      const did = await resolveHandle(handle);
      const [follows, subscribedPublications] = await Promise.all([this.source.follows(did), this.source.subscribedPublications(did)]);
      this.lens = { kind: 'me', did, handle: handle.replace(/^@/, ''), follows, subscribedPublications, fetchedAt: Date.now() };
      await putMany('meta', [['lens', this.lens]]);
      // 購読中 publication の著者を発見の入口に加える
      const newAuthors = subscribedPublications.map((p) => parseAtUri(p)?.did).filter((d): d is string => !!d);
      await this.refreshAuthors(newAuthors);
      await this.fillPublications();
      await this.fillProfiles([...new Set([...this.docs.values()].map((d) => d.did))]);
    } catch (e) {
      this.error = `レンズを設定できませんでした: ${e}`;
    } finally {
      this.status = { phase: '', done: 0, total: 0 };
    }
  }

  /**
   * フォロー中で standard.site に記事を持つ人を relay の collection 索引から探し、Tsudoi タグ付き記事を取りにいく。
   * relay の一覧は大きいので、明示操作のときだけ・ページ上限つきで走らせる。
   */
  async discoverFromFollows(maxPages = 40) {
    if (this.lens.kind !== 'me' || !this.lens.follows?.length) return 0;
    this.status = { phase: 'relay の索引からフォロー中の著者を探索中', done: 0, total: 0 };
    try {
      const cached = await get<{ dids: string[]; at: number }>('meta', 'repos-with-documents');
      let repos = cached && !stale(cached.at, 24 * 3600e3) ? cached.dids : null;
      if (!repos) {
        repos = await this.source.reposWithDocuments(maxPages);
        await putMany('meta', [['repos-with-documents', { dids: repos, at: Date.now() }]]);
      }
      const set = new Set(repos);
      const hits = this.lens.follows.filter((d) => set.has(d));
      await this.refreshAuthors(hits);
      await this.fillPublications();
      await this.fillProfiles([...new Set([...this.docs.values()].map((d) => d.did))]);
      return hits.length;
    } finally {
      this.status = { phase: '', done: 0, total: 0 };
    }
  }

  async resetCache() {
    this.stopLive();
    await clearAll();
    location.reload();
  }
}

export const store = new TsudoiStore();
// /MAGI
