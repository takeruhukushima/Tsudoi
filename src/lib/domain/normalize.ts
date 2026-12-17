// MAGI
// site.standard.document の生 record → Doc。オプトイン判定と予約タグの除去もここ。
import { LIMITS, OPT_IN_TAG, isReservedTag } from '../../config/site';
import { parseAtUri } from '../atproto/uri';
import type { Doc, StandardDocumentRecord } from '../types';
import { BADGE, normalizeDeclaration } from './authorship';

/** キャッシュや他経路から来た Doc が、現在のオプトインタグで拾われたものか */
export function isCurrentOptIn(doc: { optIn?: string }): boolean {
  return doc.optIn === OPT_IN_TAG;
}

/** キャッシュの Doc が今の形式か（オプトインタグと申告の種類）。古ければ捨てて取り直す */
export function isCurrentCachedDoc(doc: Partial<Pick<Doc, 'optIn' | 'declaration'>>): boolean {
  return isCurrentOptIn(doc) && !!doc.declaration && Object.hasOwn(BADGE, doc.declaration.kind);
}

export function isOptedIn(rec: Pick<StandardDocumentRecord, 'tags'> | undefined | null): boolean {
  return !!rec?.tags?.some((t) => typeof t === 'string' && t.trim().toLowerCase().replace(/^#/, '') === OPT_IN_TAG);
}

export function isValidDocumentRecord(rec: unknown): rec is StandardDocumentRecord {
  const r = rec as StandardDocumentRecord;
  return !!r && typeof r.site === 'string' && typeof r.title === 'string' && typeof r.publishedAt === 'string';
}

const REPO_RE = /https?:\/\/(?:www\.)?(github\.com|tangled\.org|tangled\.sh)\/[\w.@:-]+\/[\w.-]+/gi;
const CODE_TYPE_RE = /"\$type":"[^"]*(?:\.code|codeBlock|code_block|\.codeblock)[^"]*"/i;

export function extractRepoLinks(text: string, contentJson: string): string[] {
  const found = new Set<string>();
  for (const src of [text, contentJson]) for (const m of src.matchAll(REPO_RE)) found.add(m[0].replace(/\.git$/, '').replace(/[.,)]+$/, ''));
  return [...found].slice(0, 10);
}

export function detectCode(text: string, contentJson: string): boolean {
  return CODE_TYPE_RE.test(contentJson) || /```/.test(text) || /```/.test(contentJson);
}

export function normalizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const out = new Set<string>();
  for (const t of tags) {
    if (typeof t !== 'string') continue;
    const v = t.trim().toLowerCase().replace(/^#/, '');
    if (v && !isReservedTag(v)) out.add(v);
  }
  return [...out];
}

export function toDoc(uri: string, cid: string | undefined, rec: StandardDocumentRecord, now = Date.now()): Doc | null {
  const p = parseAtUri(uri);
  if (!p) return null;
  const text = (rec.textContent ?? '').slice(0, LIMITS.textContentChars);
  let contentJson = '';
  try {
    contentJson = rec.content ? JSON.stringify(rec.content) : '';
  } catch {
    /* ignore */
  }
  const labelVals = (rec.labels?.values ?? []).map((v) => v?.val).filter((v): v is string => typeof v === 'string');
  const rawTags = Array.isArray(rec.tags) ? rec.tags.filter((t): t is string => typeof t === 'string') : [];
  return {
    uri,
    cid,
    did: p.did,
    rkey: p.rkey,
    pubUri: rec.site.startsWith('at://') ? rec.site : undefined,
    site: rec.site,
    path: rec.path,
    title: rec.title.slice(0, 500),
    description: rec.description?.slice(0, 1000),
    text,
    publishedAt: rec.publishedAt,
    updatedAt: rec.updatedAt,
    tags: normalizeTags(rawTags),
    declaration: normalizeDeclaration(labelVals, rawTags),
    repoLinks: extractRepoLinks(text, contentJson),
    hasCode: detectCode(text, contentJson),
    contentType: (rec.content as { $type?: string } | undefined)?.$type,
    seenAt: now,
    bskyPostUri: rec.bskyPostRef?.uri,
    optIn: isOptedIn(rec) ? OPT_IN_TAG : '',
  };
}

export function excerpt(doc: Pick<Doc, 'description' | 'text'>, n = 160): string {
  const src = (doc.description || doc.text || '').replace(/\s+/g, ' ').trim();
  return src.length > n ? `${src.slice(0, n)}…` : src;
}
// /MAGI
