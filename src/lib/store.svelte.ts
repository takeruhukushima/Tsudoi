// MAGI
// アプリ状態とデータの流れ。
// 1) IndexedDB のキャッシュで即描画 → 2) seed・許可リスト・既知の著者から著者集合を作る →
// 3) 著者ごとに PDS を listRecords（Tsudoi タグ付きだけ残す。消えた記事はここで消える）→
// 4) publication・プロフィール・被リンク（Constellation）を補う → 5) 開いている間は Jetstream でライブ反映
//
// 表示から消してよい根拠は「著者 PDS の現在値に無い／タグが無い」か「Jetstream の delete／タグ外し update」だけ。
// seed に無い・取得に失敗した・キャッシュ形式が古い、は消す理由にならない（未確認なだけ）。
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { ALLOWLIST, LIMITS, TTL } from '../config/site';
import { idb, type KV } from './cache/idb';
import type { CommitEvent, JetstreamHandle } from './atproto/jetstream';
import { resolveHandle } from './atproto/identity';
import { pool } from './atproto/http';
import { COLLECTIONS, atUri, parseAtUri } from './atproto/uri';
import { canonicalUrl, verifyDocument, verifyPublication } from './domain/canonical';
import { isCurrentCachedDoc, isOptedIn, isValidDocumentRecord, toDoc } from './domain/normalize';
import { scoreAll, type Scored } from './domain/ranking';
import { BrowserSource, type DataSource } from './source';
import type { SeedsFile } from './atproto/seeds';
import type { AccountAge, Doc, Engagement, Lens, Profile, Publication, Verification } from './types';

interface AuthorMeta {
  refreshedAt: number;
}

const stale = (t: number | undefined, ttl: number) => !t || Date.now() - t > ttl;

/**
 * seed のどの URI を「まだ確認していない新しい発見」として扱うか。
 * 表示中でなく、かつ著者を最後に確認したのが seed の生成より前（または未確認）のものだけ。
 * 著者を seed より後に PDS で確認済みなら、PDS の現在値のほうが新しいので seed を信じない（消えた記事を毎回探し直さない）。
 */
export function unseenSeedUris(seeds: SeedsFile, shown: (uri: string) => boolean, refreshedAt: (did: string) => number | undefined): string[] {
  const seedAt = Date.parse(seeds.updatedAt) || 0;
  const out: string[] = [];
  for (const s of seeds.docs) {
    const p = parseAtUri(s.uri);
    if (!p || shown(s.uri)) continue;
    const at = refreshedAt(p.did);
    if (!at || at < seedAt) out.push(s.uri);
  }
  return out;
}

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
  /** 発見の記録：Tsudoi 記事の URI → 著者 DID（IndexedDB の discovery に永続化） */
  private known = new Map<string, string>();
  /** Jetstream で最後にその URI の記事イベントを受けた順番。listRecords 開始より後なら、古い一覧で上書き・削除しない */
  private liveSeq = new Map<string, number>();
  private seq = 0;
  private liveHandle: JetstreamHandle | null = null;
  private started = false;
  private kv: KV;

  constructor(source: DataSource = new BrowserSource(), kv: KV = idb) {
    this.source = source;
    this.kv = kv;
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
    // ライブ購読はキャッシュと無関係に先に始める（キャッシュが読めない・遅いブラウザでも OFFLINE のまま止まらない）
    this.startLive();
    try {
      await this.loadCache();
    } catch (e) {
      // キャッシュは無くても動く。読めなかったら PDS から取り直すだけ
      console.warn('[tsudoi] キャッシュを読めませんでした', e);
    }
    try {
      await this.refresh();
    } catch (e) {
      this.error = String(e);
    }
  }

  private async loadCache() {
    this.status = { phase: 'キャッシュを読み込み中', done: 0, total: 0 };
    const [docs, pubs, profiles, engagement, ages, meta, discovery] = await Promise.all([
      this.kv.getAll<Doc>('docs'),
      this.kv.getAll<Publication>('pubs'),
      this.kv.getAll<Profile>('profiles'),
      this.kv.getAll<Engagement>('engagement'),
      this.kv.getAll<AccountAge>('ages'),
      this.kv.getAll<unknown>('meta'),
      this.kv.getAll<{ did: string }>('discovery'),
    ]);
    for (const [uri, v] of discovery) if (typeof v?.did === 'string' && !this.liveSeq.has(uri)) this.known.set(uri, v.did);
    // 今の形式でない記事（別のオプトインタグで拾った・旧形式の申告）は表示用キャッシュから捨てて、その著者を取り直す。
    // URI は発見の記録に残すので、取り直しに失敗しても次回また確認しにいける
    const purged: string[] = [];
    const recheck = new Set<string>();
    for (const [k, v] of docs) {
      // 読み込み中に Jetstream で動いた記事は、ライブのほうが新しいので古いキャッシュで上書き・復活させない
      if (this.liveSeq.has(k) || this.docs.has(k)) continue;
      if (isCurrentCachedDoc(v)) this.docs.set(k, v);
      else {
        purged.push(k);
        recheck.add(v.did);
      }
    }
    if (purged.length) {
      void this.kv.delMany('docs', purged);
      this.remember(purged.map((uri) => [uri, docs.get(uri)!.did]).filter(([u, d]) => typeof d === 'string' && !!parseAtUri(u)) as [string, string][]);
    }
    // 表示用キャッシュより前からの記事（discovery 導入前のキャッシュ）も発見の記録に載せる
    this.remember([...this.docs.values()].map((d) => [d.uri, d.did]));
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
    for (const did of this.known.values()) this.authors.add(did);
  }

  // ---------------------------------------------------------------- 発見の記録

  private remember(entries: [uri: string, did: string][]) {
    const fresh = entries.filter(([uri, did]) => this.known.get(uri) !== did);
    if (fresh.length === 0) return;
    for (const [uri, did] of fresh) {
      this.known.set(uri, did);
      this.authors.add(did);
    }
    void this.kv.putMany('discovery', fresh.map(([uri, did]) => [uri, { did }]));
  }

  private forget(uris: string[]) {
    const gone = uris.filter((u) => this.known.delete(u));
    if (gone.length) void this.kv.delMany('discovery', gone);
  }

  /** 発見済みだが表示できていない URI（形式変更で捨てた・seed で新しく知った・前回確認に失敗した） */
  private pendingUris(did?: string): string[] {
    const out: string[] = [];
    for (const [uri, d] of this.known) if ((!did || d === did) && !this.docs.has(uri)) out.push(uri);
    return out;
  }

  // ---------------------------------------------------------------- 取得

  async refresh(force = false) {
    // seed（GitHub Actions 生成、URI のみ）
    this.status = { phase: 'seed を取得中', done: 0, total: 0 };
    // seed は「発見」にだけ使う。seed に無いことは削除の根拠にしない（取得に失敗しても何も消さない）
    const seeds = await this.source.seeds();
    const seedVerified = new Map<string, Verification>();
    if (seeds) {
      this.seedsInfo = { updatedAt: seeds.updatedAt, count: seeds.docs.length };
      for (const s of seeds.docs) {
        const p = parseAtUri(s.uri);
        if (p) this.authors.add(p.did);
        if (s.verified) seedVerified.set(s.uri, s.verified);
      }
      // 未確認の新しい URI は発見の記録に載せる → その著者は TTL に関係なく取り直される（pendingUris）
      const unseen = unseenSeedUris(seeds, (u) => this.docs.has(u), (d) => this.authorMeta.get(d)?.refreshedAt);
      this.remember(unseen.map((u) => [u, parseAtUri(u)!.did]));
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

  /**
   * 著者ごとに PDS を listRecords。著者の記事一覧が正（削除・タグ外しはここで反映）。
   * TTL 内の著者は省くが、発見済みで表示できていない URI を持つ著者（seed の新着など）は必ず取り直す。
   */
  async refreshAuthors(dids: string[], force = false) {
    const pending = new Set(this.pendingUris().map((u) => this.known.get(u)!));
    const targets = [...new Set(dids)].filter((d) => force || pending.has(d) || stale(this.authorMeta.get(d)?.refreshedAt, TTL.author));
    this.status = { phase: '著者の記事を確認中', done: 0, total: targets.length };
    await pool(targets, LIMITS.concurrency, async (did) => {
      try {
        await this.refreshAuthor(did);
      } finally {
        this.status = { ...this.status, done: this.status.done + 1 };
      }
    });
  }

  private async refreshAuthor(did: string) {
    // 一覧の取得開始より後に Jetstream で動いた記事は、この（古い）一覧で上書き・削除しない
    const started = ++this.seq;
    const startedAt = Date.now();
    const movedLive = (uri: string) => (this.liveSeq.get(uri) ?? 0) > started;
    let res;
    try {
      res = await this.source.authorDocs(did);
    } catch (e) {
      // 一覧が取れなくても何も消さない。表示できていない既知の記事だけ個別に確認する
      await this.checkEach(this.pendingUris(did), movedLive);
      throw e;
    }
    const seen = new Set(res.docs.map((d) => d.uri));
    // listRecords が途中までなら、見えた範囲（rkey が oldest 以上）だけ削除判定する
    const covered = (uri: string) => {
      const rkey = parseAtUri(uri)?.rkey ?? '';
      return res.complete || (!!res.oldestRkey && rkey >= res.oldestRkey);
    };
    const removed: string[] = [];
    for (const d of this.docs.values()) {
      if (d.did === did && !seen.has(d.uri) && covered(d.uri) && !movedLive(d.uri)) removed.push(d.uri);
    }
    const fresh = res.docs.filter((d) => !movedLive(d.uri));
    for (const u of removed) this.docs.delete(u);
    for (const d of fresh) this.docs.set(d.uri, d);
    // 発見の記録：一覧の範囲内で見当たらないものは忘れ、範囲外は個別に確認する
    const absent: string[] = [];
    const outside: string[] = [];
    for (const [uri, d] of this.known) {
      if (d !== did || seen.has(uri) || this.docs.has(uri) || movedLive(uri)) continue;
      (covered(uri) ? absent : outside).push(uri);
    }
    this.forget([...removed, ...absent]);
    this.remember(fresh.map((d) => [d.uri, d.did]));
    await this.checkEach(outside, movedLive);
    const meta = { refreshedAt: startedAt };
    this.authorMeta.set(did, meta);
    await Promise.all([
      this.kv.delMany('docs', removed),
      this.kv.putMany('docs', fresh.map((d) => [d.uri, d])),
      this.kv.putMany('meta', [[`author:${did}`, meta]]),
    ]);
    if (![...this.docs.values()].some((d) => d.did === did) && ![...this.known.values()].includes(did)) this.authors.delete(did);
  }

  /** 既知の URI を getRecord で1件ずつ確認。無い・タグ外しなら忘れ、読めなければ何もしない（次回また確認する） */
  private async checkEach(uris: string[], movedLive: (uri: string) => boolean) {
    await pool(uris, LIMITS.concurrency, async (uri) => {
      const r = await this.source.documentRecord(uri);
      if (movedLive(uri)) return;
      if (r.status === 'ok') {
        this.docs.set(uri, r.doc);
        await this.kv.putMany('docs', [[uri, r.doc]]);
      } else {
        if (this.docs.delete(uri)) await this.kv.delMany('docs', [uri]);
        this.forget([uri]);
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
    await Promise.all([this.kv.putMany('pubs', entries), this.kv.putMany('meta', subs)]);
  }

  async fillProfiles(dids: string[]) {
    const need = dids.filter((d) => stale(this.profiles.get(d)?.fetchedAt, TTL.profile));
    if (need.length === 0) return;
    const got = await this.source.profiles(need);
    for (const p of got) this.profiles.set(p.did, p);
    // Bluesky にプロフィールが無い DID も、再取得を抑えるため空で記録する
    const missing = need.filter((d) => !got.some((p) => p.did === d)).map((did) => ({ did, fetchedAt: Date.now() }));
    for (const p of missing) this.profiles.set(p.did, p);
    await this.kv.putMany('profiles', [...got, ...missing].map((p) => [p.did, p]));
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
    await this.kv.putMany('engagement', entries);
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
    await this.kv.putMany('ages', entries);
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
    await this.kv.putMany('meta', [[`verify:${doc.uri}`, { v, at: Date.now() }]]);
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
      this.liveSeq.set(uri, ++this.seq);
      if (e.operation === 'delete') {
        this.forget([uri]);
        if (this.docs.delete(uri)) {
          this.liveEvents++;
          void this.kv.delMany('docs', [uri]);
        }
        return;
      }
      const rec = e.record;
      if (!isValidDocumentRecord(rec)) return;
      if (!isOptedIn(rec)) {
        // タグを外した更新（タグ無しで作ってから付ける投稿もあるので、ここに来るのは「今は付いていない」だけ）
        this.forget([uri]);
        if (this.docs.delete(uri)) void this.kv.delMany('docs', [uri]);
        return;
      }
      const d = toDoc(uri, e.cid, rec);
      if (!d) return;
      this.docs.set(uri, d);
      // ライブで見つけた記事は発見の記録に残す：リロード後も seed 反映を待たずに著者 PDS を確認できる
      this.remember([[uri, d.did]]);
      this.liveEvents++;
      void this.kv.putMany('docs', [[uri, d]]);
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
      await this.kv.putMany('meta', [['lens', this.lens]]);
      return;
    }
    if (!handle) return;
    this.status = { phase: 'レンズ（購読・フォロー）を取得中', done: 0, total: 0 };
    try {
      const did = await resolveHandle(handle);
      const [follows, subscribedPublications] = await Promise.all([this.source.follows(did), this.source.subscribedPublications(did)]);
      this.lens = { kind: 'me', did, handle: handle.replace(/^@/, ''), follows, subscribedPublications, fetchedAt: Date.now() };
      await this.kv.putMany('meta', [['lens', this.lens]]);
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
      const cached = await this.kv.get<{ dids: string[]; at: number }>('meta', 'repos-with-documents');
      let repos = cached && !stale(cached.at, 24 * 3600e3) ? cached.dids : null;
      if (!repos) {
        repos = await this.source.reposWithDocuments(maxPages);
        await this.kv.putMany('meta', [['repos-with-documents', { dids: repos, at: Date.now() }]]);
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
    await this.kv.clearAll();
    location.reload();
  }
}

export const store = new TsudoiStore();
// /MAGI
