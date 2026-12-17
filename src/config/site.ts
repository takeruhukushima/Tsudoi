// MAGI
// サイト全体の設定。行き先・閾値・許可リストはコードではなくここで変える。

/** 収集の入口：このタグ（大文字小文字無視）が付いた記事だけを集計する（著者のオプトイン） */
export const OPT_IN_TAG = 'tsudoi';

/**
 * 申告（誰が書いたか）。tags と selfLabels（labels.values[].val）の両方で読む。
 * 比較は declarationKey() で正規化する（大文字小文字・#・空白/ハイフン/アンダースコアの違いを無視）。
 *   human          → 'human'
 *   human with ai  → 'human-with-ai'（Human_with_AI, human-with-ai も同じ）
 *   ai / AI        → 'ai'
 * 注意：`ai` は話題のタグとしても使われるが、Takeru の判断（2026-12-17）で申告として扱う。
 */
export const DECLARATIONS = [
  { key: 'human', tag: 'human' },
  { key: 'human-with-ai', tag: 'human with ai' },
  { key: 'ai', tag: 'ai' },
] as const;
export type DeclarationKey = (typeof DECLARATIONS)[number]['key'];

export function declarationKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/^#/, '').trim().replace(/[\s_-]+/g, '-');
}

const DECLARATION_KEYS = new Set<string>(DECLARATIONS.map((d) => d.key));
export const isDeclarationKey = (k: string): k is DeclarationKey => DECLARATION_KEYS.has(k);

/** 通常のタグ表示・タグ検索から外す予約タグ（オプトインタグと申告タグ） */
export function isReservedTag(raw: string): boolean {
  const k = declarationKey(raw);
  return k === OPT_IN_TAG || DECLARATION_KEYS.has(k);
}

export const ENDPOINTS = {
  jetstream: [
    'wss://jetstream2.us-east.bsky.network/subscribe',
    'wss://jetstream1.us-east.bsky.network/subscribe',
    'wss://jetstream1.us-west.bsky.network/subscribe',
  ],
  relay: 'https://relay1.us-east.bsky.network',
  plc: 'https://plc.directory',
  constellation: 'https://constellation.microcosm.blue',
  /** public.api.bsky.app は searchPosts を 403 にするので使わない。プロフィールのみ api.bsky.app */
  bskyAppView: 'https://api.bsky.app',
  /** GitHub Actions が生成する seed（URI だけの一覧）。無くても動く */
  seeds: './data/seeds.json',
};

/**
 * 許可リスト。publication の at-uri か著者 DID。
 * - 発見の入口（タグを見落としても著者単位で listRecords する）
 * - タグ便乗スパムを薄める重み
 * - 「許可リスト」レンズの母集団
 */
export const ALLOWLIST = {
  publications: [] as string[],
  dids: [] as string[],
};

/** エンジニア判定スコア用の補助タグ（含めるかどうかではなく、並び順の補助） */
export const ENGINEERING_TAGS = new Set([
  'programming', 'engineering', 'software', 'dev', 'webdev', 'web', 'frontend', 'backend', 'infra', 'devops', 'sre',
  'rust', 'go', 'golang', 'typescript', 'javascript', 'python', 'zig', 'swift', 'kotlin', 'c', 'cpp', 'haskell', 'ocaml', 'elixir',
  'svelte', 'react', 'astro', 'vite', 'node', 'deno', 'bun', 'wasm', 'webassembly',
  'atproto', 'bluesky', 'cloudflare', 'database', 'sql', 'sqlite', 'postgres', 'linux', 'nix', 'security',
  'ml', 'llm', 'oss', 'opensource', 'git', 'api', 'architecture', 'testing',
  'プログラミング', '開発', 'エンジニア', 'インフラ', 'セキュリティ',
]);

/** シンジケーション判定：loose（https）サイトのうち明らかに商業転載のホスト */
export const SYNDICATION_HOST_DENYLIST = new Set<string>([
  'dev.to', 'www.newsweek.com', 'president.jp', 'prtimes.jp', 'times.abema.tv',
]);
/** 1著者が24時間でこれを超えて Tsudoi 記事を出したら転載ボット扱いで除外 */
export const SYNDICATION_DAILY_CAP = 20;

export const RANKING = {
  gravity: 1.5,
  weights: { recommend: 3, subscription: 0.5, mention: 1, read: 0.3, engineering: 0.5, allowlist: 2 },
  /** レンズ「自分」で、フォロー中の人の推薦・購読中 publication の記事に掛ける倍率 */
  lensBoost: { followedRecommender: 3, subscribedPublication: 2 },
};

export const LIMITS = {
  /** 著者ごとの listRecords ページ数上限（100件/ページ） */
  authorPages: 5,
  /** 同時リクエスト数 */
  concurrency: 4,
  /** エンゲージメントを取りに行く記事数（新しい順＋上位） */
  engagementTop: 120,
  /** 推薦者の重みを個別に調べる上限 */
  recommendersPerDoc: 40,
  /** レンズ用フォロー取得の上限 */
  follows: 3000,
  /** 検索用に保存する本文の長さ */
  textContentChars: 8000,
};

/** キャッシュの有効期限（ms） */
export const TTL = {
  author: 30 * 60e3,
  engagement: 15 * 60e3,
  profile: 24 * 3600e3,
  accountAge: 7 * 24 * 3600e3,
  publication: 6 * 3600e3,
  lens: 6 * 3600e3,
  verification: 24 * 3600e3,
};
// /MAGI
