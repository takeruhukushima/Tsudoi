// MAGI
// 篩い分け（シンジケーション除去・エンジニア判定）とランキング。
// 推薦は 1日中央値 50件前後しかないので、推薦だけで並べない：推薦・購読・Bluesky 言及・既読・新しさを混ぜる。
// 「全世界の集計」ではなく、レンズ（全体／許可リスト／自分の購読・フォロー）ごとの視点別ランキング。
import { ALLOWLIST, ENGINEERING_TAGS, RANKING, SYNDICATION_DAILY_CAP, SYNDICATION_HOST_DENYLIST } from '../../config/site';
import type { AccountAge, Doc, Engagement, Lens } from '../types';
import { isCurrentOptIn } from './normalize';

export function isAllowlisted(doc: Pick<Doc, 'did' | 'pubUri'>, allow = ALLOWLIST): boolean {
  return allow.dids.includes(doc.did) || (!!doc.pubUri && allow.publications.includes(doc.pubUri));
}

/** エンジニア判定スコア 0..5（収集の可否ではなく、並びの補助） */
export function engineeringScore(doc: Pick<Doc, 'tags' | 'repoLinks' | 'hasCode' | 'did' | 'pubUri'>, allow = ALLOWLIST): number {
  const tagHits = doc.tags.filter((t) => ENGINEERING_TAGS.has(t)).length;
  return Math.min(2, tagHits) + (doc.repoLinks.length > 0 ? 1 : 0) + (doc.hasCode ? 1 : 0) + (isAllowlisted(doc, allow) ? 1 : 0);
}

/** 著者ごとの直近24時間の記事数 */
export function dailyCounts(docs: Pick<Doc, 'did' | 'publishedAt'>[], now = Date.now()): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of docs) if (now - Date.parse(d.publishedAt) < 86400e3) m.set(d.did, (m.get(d.did) ?? 0) + 1);
  return m;
}

export function isSyndicationLike(doc: Pick<Doc, 'site' | 'pubUri' | 'did'>, daily: Map<string, number>, allow = ALLOWLIST): boolean {
  if (isAllowlisted(doc, allow)) return false;
  if (!doc.pubUri && /^https?:\/\//.test(doc.site)) {
    try {
      if (SYNDICATION_HOST_DENYLIST.has(new URL(doc.site).host)) return true;
    } catch {
      /* ignore */
    }
  }
  return (daily.get(doc.did) ?? 0) > SYNDICATION_DAILY_CAP;
}

/** 推薦者の重み 0.1..1：アカウント年齢と実績（Tsudoi 著者・許可リスト） */
export function recommenderWeight(age: AccountAge | undefined, isKnownAuthor: boolean, now = Date.now()): number {
  let w: number;
  if (!age?.createdAt) w = 0.5;
  else {
    const days = (now - Date.parse(age.createdAt)) / 86400e3;
    w = days < 7 ? 0.1 : 0.3 + 0.4 * Math.min(1, days / 365);
  }
  if (isKnownAuthor) w += 0.3;
  return Math.min(1, w);
}

export interface ScoreContext {
  ages: Map<string, AccountAge>;
  knownAuthors: Set<string>;
  lens: Lens;
  now?: number;
}

export interface Scored {
  doc: Doc;
  points: number;
  trend: number;
  /** 自己推薦を除いた推薦数（表示用） */
  recommends: number;
  eng: number;
}

export function points(doc: Doc, eng: Engagement | undefined, ctx: ScoreContext): { points: number; recommends: number; eng: number } {
  const W = RANKING.weights;
  const now = ctx.now ?? Date.now();
  const engScore = engineeringScore(doc);
  if (!eng) return { points: W.engineering * engScore + (isAllowlisted(doc) ? W.allowlist : 0), recommends: 0, eng: engScore };
  const follows = ctx.lens.kind === 'me' ? new Set(ctx.lens.follows ?? []) : null;
  const listed = eng.recommenders.filter((d) => d !== doc.did);
  const selfIncluded = eng.recommenders.includes(doc.did);
  let rec = 0;
  for (const r of listed) {
    let w = recommenderWeight(ctx.ages.get(r), ctx.knownAuthors.has(r), now);
    if (follows?.has(r)) w *= RANKING.lensBoost.followedRecommender;
    rec += w;
  }
  // 上限で列挙しきれなかった推薦者は中間の重みで数える
  const unlisted = Math.max(0, eng.recommends - eng.recommenders.length);
  rec += unlisted * 0.5;
  const recommends = Math.max(0, eng.recommends - (selfIncluded ? 1 : 0));
  let p =
    W.recommend * rec +
    W.subscription * Math.log2(1 + eng.subscriptions) +
    W.mention * Math.log2(1 + eng.mentions) +
    W.read * Math.log2(1 + eng.reads) +
    W.engineering * engScore +
    (isAllowlisted(doc) ? W.allowlist : 0);
  if (ctx.lens.kind === 'me' && doc.pubUri && ctx.lens.subscribedPublications?.includes(doc.pubUri)) p *= RANKING.lensBoost.subscribedPublication;
  return { points: p, recommends, eng: engScore };
}

/** HN 型： (score + 1) / (age_h + 2)^gravity */
export function hnTrend(score: number, publishedAt: string, now = Date.now(), gravity = RANKING.gravity): number {
  const ageH = Math.max(0, (now - Date.parse(publishedAt)) / 3600e3);
  return (score + 1) / Math.pow(ageH + 2, gravity);
}

export function lensFilter(doc: Doc, lens: Lens): boolean {
  if (lens.kind === 'allowlist') return isAllowlisted(doc);
  return true;
}

export function scoreAll(docs: Doc[], engagement: Map<string, Engagement>, ctx: ScoreContext): Scored[] {
  const now = ctx.now ?? Date.now();
  const daily = dailyCounts(docs, now);
  const out: Scored[] = [];
  for (const doc of docs) {
    if (!isCurrentOptIn(doc)) continue;
    if (isSyndicationLike(doc, daily)) continue;
    if (!lensFilter(doc, ctx.lens)) continue;
    // 未来日付の publishedAt は現在時刻として扱う（先頭固定の抜け道を塞ぐ）
    const published = Date.parse(doc.publishedAt) > now ? new Date(now).toISOString() : doc.publishedAt;
    const p = points(doc, engagement.get(doc.uri), ctx);
    out.push({ doc, points: p.points, recommends: p.recommends, eng: p.eng, trend: hnTrend(p.points, published, now) });
  }
  return out;
}
// /MAGI
