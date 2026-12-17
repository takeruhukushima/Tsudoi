// MAGI
// アプリ内部の正規化済みデータ型。lexicon の生 record（site.standard.*）はデータ層で変換してからここに入る。

export type Authorship = 'human' | 'ai-assisted' | 'weai' | 'ai-generated' | 'undeclared' | 'conflict';

export interface Declaration {
  kind: Authorship;
  /** どこから読んだか */
  source: 'labels' | 'tags' | 'none';
  /** labels 優先で決まったが tags と食い違っていた */
  tagsDisagree: boolean;
  /** 矛盾時に見つかった値（表示用） */
  values: string[];
}

export type Verification = 'verified' | 'mismatch' | 'unknown';

/** site.standard.document の生 record（必要な部分だけ） */
export interface StandardDocumentRecord {
  $type?: 'site.standard.document';
  site: string;
  path?: string;
  title: string;
  description?: string;
  publishedAt: string;
  updatedAt?: string;
  tags?: string[];
  textContent?: string;
  content?: unknown;
  labels?: { $type?: string; values?: { val: string }[] };
  contributors?: { did: string; role?: string; displayName?: string }[];
  bskyPostRef?: { uri: string; cid: string };
}

export interface StandardPublicationRecord {
  url: string;
  name: string;
  description?: string;
  preferences?: { showInDiscover?: boolean };
}

export interface Doc {
  uri: string;
  cid?: string;
  did: string;
  rkey: string;
  /** publication の at-uri（loose の場合 undefined） */
  pubUri?: string;
  /** loose の https site */
  site: string;
  path?: string;
  title: string;
  description?: string;
  /** 検索用に切り詰めた本文 */
  text: string;
  publishedAt: string;
  updatedAt?: string;
  /** 表示用タグ（予約タグ除去・小文字化済み） */
  tags: string[];
  declaration: Declaration;
  /** 本文中の GitHub / Tangled リンク */
  repoLinks: string[];
  hasCode: boolean;
  contentType?: string;
  /** 最後に PDS / Jetstream から確認した時刻 */
  seenAt: number;
  bskyPostUri?: string;
  /** 拾ったときのオプトインタグ（キャッシュの検証用。現在の OPT_IN_TAG と違えば捨てる） */
  optIn: string;
}

export interface Publication {
  uri: string;
  did: string;
  url: string;
  name: string;
  description?: string;
  fetchedAt: number;
}

export interface Profile {
  did: string;
  handle?: string;
  displayName?: string;
  avatar?: string;
  fetchedAt: number;
}

export interface Engagement {
  uri: string;
  recommends: number;
  /** 推薦者 DID（自己推薦の除外と重み付け用、上限あり） */
  recommenders: string[];
  /** publication の購読数 */
  subscriptions: number;
  /** Bluesky での言及（at-uri と canonical URL の両方、distinct DID ベース） */
  mentions: number;
  /** Standard Reader 等の既読 */
  reads: number;
  fetchedAt: number;
}

export interface AccountAge {
  did: string;
  /** PLC の最初の操作時刻（did:web は undefined） */
  createdAt?: string;
  fetchedAt: number;
}

export interface Lens {
  kind: 'global' | 'allowlist' | 'me';
  /** me のときの DID とハンドル */
  did?: string;
  handle?: string;
  follows?: string[];
  subscribedPublications?: string[];
  fetchedAt?: number;
}
// /MAGI
