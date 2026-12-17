// MAGI
// GitHub Actions が Jetstream を追って作る静的 seed。中身は Tsudoi タグ付き記事の URI と検証結果だけで、本文は持たない。
// 本文・タイトル等は毎回ブラウザが著者の PDS から取り直す（削除・更新はそこで反映される）。
import { ENDPOINTS } from '../../config/site';
import type { Verification } from '../types';
import { getJson } from './http';

export interface SeedsFile {
  version: 1;
  updatedAt: string;
  /** Jetstream の time_us */
  cursor: number;
  docs: { uri: string; verified?: Verification }[];
  /** 収集の抜け（cursor が古すぎて取り直せなかった期間） */
  gaps?: { from: string; to: string }[];
}

export async function fetchSeeds(): Promise<SeedsFile | null> {
  try {
    // GitHub Pages は cache-control: max-age=600 を返すので、既定だと最大10分前の seed を掴む。
    // no-cache は ETag で毎回再検証する（変わっていなければ 304 で本体は落とさない）。URL に乱数は付けない
    return await getJson<SeedsFile>(ENDPOINTS.seeds, { timeoutMs: 8000, cache: 'no-cache' });
  } catch {
    return null;
  }
}
// /MAGI
