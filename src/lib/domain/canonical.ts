// MAGI
// canonical URL の組み立てと検証。
// publication の url + document の path。loose（https site）は site + path。
// 検証：/.well-known/site.standard.publication と <link rel="site.standard.document">。
// ブラウザからは CORS で読めないサイトが多いので、読めなければ unknown（失敗ではない）。
// seeds を作る GitHub Actions 側（CORS なし）で検証した結果があればそちらを使う。
import type { Doc, Publication, Verification } from '../types';

export function joinUrl(base: string, path?: string): string {
  const b = base.replace(/\/+$/, '');
  if (!path) return b;
  return `${b}/${path.replace(/^\/+/, '')}`;
}

export function canonicalUrl(doc: Pick<Doc, 'site' | 'path' | 'pubUri'>, pub?: Pick<Publication, 'url'>): string | undefined {
  if (doc.pubUri) return pub ? joinUrl(pub.url, doc.path) : undefined;
  if (/^https?:\/\//.test(doc.site)) return joinUrl(doc.site, doc.path);
  return undefined;
}

export function wellKnownUrl(pubUrl: string): string {
  const u = new URL(pubUrl);
  const sub = u.pathname.replace(/\/+$/, '');
  return `${u.origin}/.well-known/site.standard.publication${sub}`;
}

export function findDocumentLink(html: string): string | undefined {
  const m = /<link\b[^>]*\brel=["']site\.standard\.document["'][^>]*>/i.exec(html);
  if (!m) return undefined;
  return /\bhref=["']([^"']+)["']/i.exec(m[0])?.[1];
}

async function tryText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null; // CORS・ネットワーク：判定不能
  }
}

export async function verifyPublication(pub: Pick<Publication, 'uri' | 'url'>): Promise<Verification> {
  const body = await tryText(wellKnownUrl(pub.url));
  if (body === null) return 'unknown';
  return body.trim() === pub.uri ? 'verified' : 'mismatch';
}

export async function verifyDocument(docUri: string, url: string): Promise<Verification> {
  const html = await tryText(url);
  if (html === null) return 'unknown';
  const href = findDocumentLink(html);
  if (!href) return 'unknown';
  return href === docUri ? 'verified' : 'mismatch';
}
// /MAGI
