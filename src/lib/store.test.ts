// MAGI
// 「一度表示された記事が消え、seed 反映後に戻る」問題の回帰テスト。
// PDS・seed・Jetstream・IndexedDB を偽物に差し替えて、ストアの整合性（何を根拠に表示し、何を根拠に消すか）を固定する。
import { describe, expect, it } from 'vitest';
import type { CommitEvent } from './atproto/jetstream';
import type { SeedsFile } from './atproto/seeds';
import type { KV, StoreName } from './cache/idb';
import { toDoc } from './domain/normalize';
import type { AuthorDocs, DataSource, DocCheck } from './source';
import { TsudoiStore, unseenSeedUris } from './store.svelte';
import type { Doc } from './types';

const A = 'did:plc:author';
const uriOf = (rkey: string, did = A) => `at://${did}/site.standard.document/${rkey}`;
const rec = (tags: string[]) => ({ site: 'https://blog.example', path: '/p', title: 't', publishedAt: '2026-12-17T12:27:46Z', tags });

/** 著者 PDS（現在値）＋ seed ＋ Jetstream の偽物 */
class FakeNet implements DataSource {
  pds = new Map<string, ReturnType<typeof rec>>();
  seedFile: SeedsFile | null = null;
  failList = false;
  failGet = false;
  listCalls = 0;
  /** 設定すると listRecords は「呼ばれた時点の一覧」を持ったまま、gate が開くまで返らない */
  gate: Promise<void> | null = null;
  emit: (e: CommitEvent) => void = () => {};
  liveStarted = false;

  put(rkey: string, tags: string[]) {
    this.pds.set(uriOf(rkey), rec(tags));
  }
  live(onCommit: (e: CommitEvent) => void) {
    this.liveStarted = true;
    this.emit = onCommit;
    return { close() {} };
  }
  /** Jetstream の commit を流す（PDS にも反映） */
  commit(rkey: string, op: 'create' | 'update' | 'delete', tags: string[] = []) {
    if (op === 'delete') this.pds.delete(uriOf(rkey));
    else this.put(rkey, tags);
    this.emit({ did: A, time_us: Date.now() * 1000, collection: 'site.standard.document', rkey, operation: op, record: op === 'delete' ? undefined : rec(tags), cid: 'c' });
  }
  seeds = async () => this.seedFile;
  async authorDocs(did: string): Promise<AuthorDocs> {
    this.listCalls++;
    if (this.failList) throw new Error('listRecords failed');
    const snapshot = [...this.pds].filter(([u]) => u.startsWith(`at://${did}/`));
    if (this.gate) await this.gate;
    const docs = snapshot.map(([u, r]) => toDoc(u, 'c', r)).filter((d): d is Doc => !!d && d.optIn === 'tsudoi');
    return { docs, complete: true };
  }
  async documentRecord(uri: string): Promise<DocCheck> {
    if (this.failGet) throw new Error('getRecord failed');
    const r = this.pds.get(uri);
    const d = r ? toDoc(uri, 'c', r) : null;
    return d && d.optIn === 'tsudoi' ? { status: 'ok', doc: d } : { status: 'gone' };
  }
  publication = async () => null;
  profiles = async () => [];
  engagement = async () => ({ recommends: 0, recommenders: [], mentions: 0, reads: 0 });
  subscriptions = async () => 0;
  accountCreatedAt = async () => undefined;
  follows = async () => [];
  subscribedPublications = async () => [];
  reposWithDocuments = async () => [];
}

/** IndexedDB の代わり（リロードをまたいで残る）。clearAll は本物と同じく discovery を残す */
class MemoryKV implements KV {
  data = new Map<StoreName, Map<string, unknown>>();
  private s(n: StoreName) {
    if (!this.data.has(n)) this.data.set(n, new Map());
    return this.data.get(n)!;
  }
  async getAll<T>(n: StoreName) {
    return new Map(structuredClone([...this.s(n)])) as Map<string, T>;
  }
  async get<T>(n: StoreName, k: string) {
    return structuredClone(this.s(n).get(k)) as T | undefined;
  }
  async putMany<T>(n: StoreName, entries: [string, T][]) {
    for (const [k, v] of entries) this.s(n).set(k, JSON.parse(JSON.stringify(v)));
  }
  async delMany(n: StoreName, keys: string[]) {
    for (const k of keys) this.s(n).delete(k);
  }
  async clearAll() {
    for (const [n, m] of this.data) if (n !== 'discovery') m.clear();
  }
}

const seedNow = (...rkeys: string[]): SeedsFile => ({ version: 1, updatedAt: new Date(Date.now() + 1).toISOString(), cursor: 0, docs: rkeys.map((r) => ({ uri: uriOf(r) })) });
const settle = () => new Promise((r) => setTimeout(r, 0));
async function boot(net: FakeNet, kv: KV) {
  const s = new TsudoiStore(net, kv);
  await s.start();
  await settle();
  return s;
}

describe('seed は新着の明示信号', () => {
  it('著者を TTL 内に確認済みでも、seed に未表示の URI が入ったら著者を取り直して表示する', async () => {
    const net = new FakeNet();
    const kv = new MemoryKV();
    net.put('old', ['Tsudoi']);
    net.seedFile = seedNow('old');
    const first = await boot(net, kv);
    expect(first.docs.has(uriOf('old'))).toBe(true);

    // 著者確認の後に、タグ付きの新しい記事が PDS に入り、少し遅れて seed にも入る
    net.put('new', ['Tsudoi', 'Human']);
    await new Promise((r) => setTimeout(r, 5));
    net.seedFile = seedNow('old', 'new');
    const calls = net.listCalls;
    const reloaded = await boot(net, kv); // 30分の TTL 内のリロード
    expect(net.listCalls).toBe(calls + 1);
    expect(reloaded.docs.get(uriOf('new'))?.declaration.kind).toBe('human');
  });

  it('TTL 内で seed にも新着が無ければ、著者を取り直さない（TTL は従来どおり効く）', async () => {
    const net = new FakeNet();
    const kv = new MemoryKV();
    net.put('old', ['Tsudoi']);
    net.seedFile = seedNow('old');
    await boot(net, kv);
    const calls = net.listCalls;
    await boot(net, kv);
    expect(net.listCalls).toBe(calls);
  });

  it('著者を seed より後に PDS で確認済みなら、seed の URI を新着扱いしない（消えた記事を探し続けない）', () => {
    const seeds = { version: 1 as const, updatedAt: '2026-12-17T12:00:00Z', cursor: 0, docs: [{ uri: uriOf('x') }] };
    expect(unseenSeedUris(seeds, () => false, () => Date.parse('2026-12-17T12:10:00Z'))).toEqual([]);
    expect(unseenSeedUris(seeds, () => false, () => Date.parse('2026-12-17T11:50:00Z'))).toEqual([uriOf('x')]);
    expect(unseenSeedUris(seeds, () => false, () => undefined)).toEqual([uriOf('x')]);
    expect(unseenSeedUris(seeds, () => true, () => undefined)).toEqual([]);
  });

  it('seed から URI が消えても、PDS に記事と Tsudoi タグが残っていれば表示され続ける', async () => {
    const net = new FakeNet();
    const kv = new MemoryKV();
    net.put('a', ['Tsudoi']);
    net.seedFile = seedNow('a');
    const s = await boot(net, kv);
    net.seedFile = seedNow();
    await s.refresh(true);
    expect(s.docs.has(uriOf('a'))).toBe(true);
    net.seedFile = null; // seed が取れない
    await s.refresh(true);
    expect(s.docs.has(uriOf('a'))).toBe(true);
    const reloaded = await boot(net, kv);
    expect(reloaded.docs.has(uriOf('a'))).toBe(true);
  });
});

describe('live と listRecords の競合', () => {
  it('listRecords 実行中に live で受けた記事は、古い一覧結果で削除されない', async () => {
    const net = new FakeNet();
    const kv = new MemoryKV();
    net.put('a', ['Tsudoi']);
    net.seedFile = seedNow('a');
    const s = await boot(net, kv);

    let open!: () => void;
    net.gate = new Promise((r) => (open = r));
    const refreshing = s.refresh(true); // 一覧は「a だけ」の時点で取られる
    await settle();
    net.commit('b', 'create', []); // Leaflet はタグ無しで作ってから
    net.commit('b', 'update', ['Tsudoi', 'Human']); // タグを付ける
    expect(s.docs.has(uriOf('b'))).toBe(true);
    open();
    await refreshing;
    expect(s.docs.get(uriOf('b'))?.declaration.kind).toBe('human');
    expect(s.docs.has(uriOf('a'))).toBe(true);
  });

  it('listRecords 実行中に live で削除された記事を、古い一覧結果で復活させない', async () => {
    const net = new FakeNet();
    const kv = new MemoryKV();
    net.put('a', ['Tsudoi']);
    net.seedFile = seedNow('a');
    const s = await boot(net, kv);
    let open!: () => void;
    net.gate = new Promise((r) => (open = r));
    const refreshing = s.refresh(true);
    await settle();
    net.commit('a', 'delete');
    open();
    await refreshing;
    expect(s.docs.has(uriOf('a'))).toBe(false);
  });
});

describe('失敗は削除ではない', () => {
  it('著者の再取得が失敗しても、既存表示は消えない', async () => {
    const net = new FakeNet();
    const kv = new MemoryKV();
    net.put('a', ['Tsudoi']);
    net.seedFile = seedNow('a');
    const s = await boot(net, kv);
    net.failList = true;
    net.failGet = true;
    await s.refresh(true);
    expect(s.docs.has(uriOf('a'))).toBe(true);
    const reloaded = await boot(net, kv);
    expect(reloaded.docs.has(uriOf('a'))).toBe(true);
  });

  it('形式が古くて捨てたキャッシュの記事も、一覧取得に失敗したら getRecord で取り戻す。それも失敗したら次回また確認する', async () => {
    const net = new FakeNet();
    const kv = new MemoryKV();
    net.put('a', ['Tsudoi', 'Human']);
    const old = { ...toDoc(uriOf('a'), 'c', rec(['Tsudoi']))!, declaration: { kind: 'authorship-human', source: 'tags', tagsDisagree: false, values: [] } };
    await kv.putMany('docs', [[uriOf('a'), old]]);
    await kv.putMany('meta', [[`author:${A}`, { refreshedAt: Date.now() }]]);

    net.failList = true;
    net.failGet = true;
    const s1 = await boot(net, kv);
    expect(s1.docs.has(uriOf('a'))).toBe(false); // 表示できる形式が無い（未確認）

    net.failGet = false;
    const s2 = await boot(net, kv); // 一覧は失敗したまま、個別確認で取り戻す
    expect(s2.docs.get(uriOf('a'))?.declaration.kind).toBe('human');
  });
});

describe('live で見つけた記事はリロード後も見つけ直せる', () => {
  it('seed 未反映のまま再初期化しても、著者 PDS から再発見する', async () => {
    const net = new FakeNet();
    const kv = new MemoryKV();
    net.seedFile = seedNow(); // seed はまだ空
    const s = await boot(net, kv);
    net.commit('b', 'create', []);
    net.commit('b', 'update', ['Tsudoi', 'Human']);
    await settle();
    expect(s.docs.has(uriOf('b'))).toBe(true);

    const reloaded = await boot(net, kv);
    expect(reloaded.docs.get(uriOf('b'))?.declaration.kind).toBe('human');
  });

  it('「キャッシュを消す」の後でも、発見の記録から著者 PDS を確認して再発見する', async () => {
    const net = new FakeNet();
    const kv = new MemoryKV();
    net.seedFile = seedNow();
    await boot(net, kv);
    net.commit('b', 'update', ['Tsudoi', 'Human']);
    await settle();

    await kv.clearAll();
    expect((await kv.getAll('docs')).size).toBe(0);
    const reloaded = await boot(net, kv);
    expect(reloaded.docs.has(uriOf('b'))).toBe(true);
  });
});

describe('消えるのは PDS から削除・タグ外しのときだけ', () => {
  async function shown() {
    const net = new FakeNet();
    const kv = new MemoryKV();
    net.put('a', ['Tsudoi']);
    net.seedFile = seedNow('a');
    const s = await boot(net, kv);
    expect(s.docs.has(uriOf('a'))).toBe(true);
    return { net, kv, s };
  }

  it('PDS から削除された（一覧で確認）', async () => {
    const { net, kv, s } = await shown();
    net.pds.delete(uriOf('a'));
    await s.refresh(true);
    expect(s.docs.has(uriOf('a'))).toBe(false);
    expect((await boot(net, kv)).docs.has(uriOf('a'))).toBe(false);
  });

  it('Tsudoi タグを外した（一覧で確認）', async () => {
    const { net, kv, s } = await shown();
    net.put('a', ['Human']);
    await s.refresh(true);
    expect(s.docs.has(uriOf('a'))).toBe(false);
    expect((await boot(net, kv)).docs.has(uriOf('a'))).toBe(false);
  });

  it('Jetstream の delete／タグ外し update', async () => {
    const { net, s } = await shown();
    net.put('b', ['Tsudoi']);
    await s.refresh(true);
    net.commit('a', 'delete');
    net.commit('b', 'update', ['rust']);
    expect(s.docs.has(uriOf('a'))).toBe(false);
    expect(s.docs.has(uriOf('b'))).toBe(false);
  });

  it('getRecord で RecordNotFound／タグ無しと確認できたときだけ、表示できていない既知の URI を忘れる', async () => {
    const net = new FakeNet();
    const kv = new MemoryKV();
    net.seedFile = seedNow('gone');
    net.failList = true;
    const s1 = await boot(net, kv);
    expect(s1.docs.has(uriOf('gone'))).toBe(false);
    expect((await kv.getAll('discovery')).has(uriOf('gone'))).toBe(false);
  });
});

describe('キャッシュが読めない・遅いブラウザでも起動が止まらない', () => {
  it('キャッシュの読み込みが失敗しても、ライブ購読を始めて PDS から表示する', async () => {
    const net = new FakeNet();
    const kv = new MemoryKV();
    kv.getAll = async () => {
      throw new Error('IndexedDB broken');
    };
    net.put('a', ['Tsudoi']);
    net.seedFile = seedNow('a');
    const s = await boot(net, kv);
    expect(net.liveStarted).toBe(true);
    expect(s.docs.has(uriOf('a'))).toBe(true);
  });

  it('キャッシュの読み込みが返ってこなくても、ライブ購読は先に始まっている', async () => {
    const net = new FakeNet();
    const kv = new MemoryKV();
    kv.getAll = () => new Promise(() => {});
    const s = new TsudoiStore(net, kv);
    void s.start();
    await settle();
    expect(net.liveStarted).toBe(true);
    net.commit('b', 'update', ['Tsudoi']);
    expect(s.docs.has(uriOf('b'))).toBe(true);
  });

  it('読み込み中に live で更新・削除された記事を、遅れて届いた古いキャッシュで上書き・復活させない', async () => {
    const net = new FakeNet();
    const kv = new MemoryKV();
    await kv.putMany('docs', [
      [uriOf('b'), toDoc(uriOf('b'), 'c', rec(['Tsudoi']))!],
      [uriOf('d'), toDoc(uriOf('d'), 'c', rec(['Tsudoi']))!],
    ]);
    const realGetAll = kv.getAll.bind(kv);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    kv.getAll = async <T,>(n: StoreName) => {
      await gate;
      return realGetAll<T>(n);
    };
    net.seedFile = seedNow();
    // PDS の取り直しで直ってしまわないよう、PDS は読めないことにする（キャッシュとライブの順序だけを見る）
    net.failList = true;
    net.failGet = true;
    const s = new TsudoiStore(net, kv);
    const starting = s.start();
    await settle();
    net.commit('b', 'update', ['Tsudoi', 'Human']);
    net.commit('d', 'delete');
    release();
    await starting;
    expect(s.docs.get(uriOf('b'))?.declaration.kind).toBe('human');
    expect(s.docs.has(uriOf('d'))).toBe(false);
  });
});
// /MAGI
