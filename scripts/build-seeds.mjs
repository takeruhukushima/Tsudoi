// MAGI
// GitHub Actions の cron で動かす seed 生成。Worker も DB も使わない。
// Jetstream を前回の cursor から追いつくまで読み、Tsudoi タグ付き document の URI だけを public/data/seeds.json に書く。
// 本文は持たない（ブラウザが毎回 PDS から取り直す）。CORS の無いここで canonical URL の検証もしておく。
//
// usage:
//   node scripts/build-seeds.mjs [--prev <path|url>] [--out public/data/seeds.json] [--max-seconds 300] [--bootstrap-hours 2]
// 前回の seeds は、デプロイ済みサイトの /data/seeds.json を --prev に渡す（状態はデプロイ物の中にだけある）。
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, arr) => (a.startsWith('--') ? [...acc, [a.slice(2), arr[i + 1]]] : acc), []),
);
const OUT = args.out ?? 'public/data/seeds.json';
const MAX_SECONDS = Number(args['max-seconds'] ?? 300);
const BOOTSTRAP_HOURS = Number(args['bootstrap-hours'] ?? 2);
const OPT_IN_TAG = 'tsudoi';
const JETSTREAM = 'wss://jetstream2.us-east.bsky.network/subscribe';
const PLC = 'https://plc.directory';
/** 1回の実行で存在確認する既存 seed の数（削除済みを掃除する） */
const RECHECK_PER_RUN = 60;
/** cursor の先頭がこれ以上ずれていたら「抜け」として記録 */
const GAP_TOLERANCE_US = 5 * 60 * 1e6;

const log = (...a) => console.error('[seeds]', ...a);

async function loadPrev(src) {
  if (!src) return null;
  try {
    if (/^https?:\/\//.test(src)) {
      const r = await fetch(src, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) return null;
      return await r.json();
    }
    return JSON.parse(await readFile(src, 'utf8'));
  } catch (e) {
    log('no previous seeds:', e.message);
    return null;
  }
}

const isOptedIn = (rec) => Array.isArray(rec?.tags) && rec.tags.some((t) => typeof t === 'string' && t.trim().toLowerCase().replace(/^#/, '') === OPT_IN_TAG);
const valid = (rec) => rec && typeof rec.site === 'string' && typeof rec.title === 'string' && typeof rec.publishedAt === 'string';

// ---------------------------------------------------------------- Jetstream

function consume(cursorUs, stopAtUs, onCommit) {
  return new Promise((resolve) => {
    const q = new URLSearchParams();
    q.append('wantedCollections', 'site.standard.document');
    q.set('cursor', String(cursorUs));
    const ws = new WebSocket(`${JETSTREAM}?${q}`);
    let lastUs = cursorUs;
    let firstUs = 0;
    let n = 0;
    const done = (reason) => {
      clearTimeout(timer);
      try {
        ws.close();
      } catch {}
      resolve({ lastUs, firstUs, events: n, reason });
    };
    const timer = setTimeout(() => done('max-seconds'), MAX_SECONDS * 1000);
    ws.onmessage = (m) => {
      const e = JSON.parse(m.data);
      n++;
      if (!firstUs) firstUs = e.time_us;
      lastUs = e.time_us;
      if (e.kind === 'commit' && e.commit?.collection === 'site.standard.document') onCommit(e);
      if (e.time_us >= stopAtUs) done('caught-up');
    };
    ws.onerror = (e) => {
      log('ws error', e.message ?? '');
      done('error');
    };
    ws.onclose = () => done('closed');
  });
}

// ---------------------------------------------------------------- PDS / 検証

const pdsCache = new Map();
async function pdsOf(did) {
  if (pdsCache.has(did)) return pdsCache.get(did);
  let doc;
  if (did.startsWith('did:plc:')) doc = await (await fetch(`${PLC}/${did}`)).json();
  else if (did.startsWith('did:web:')) doc = await (await fetch(`https://${decodeURIComponent(did.slice(8).split(':')[0])}/.well-known/did.json`)).json();
  const svc = doc?.service?.find((s) => s.id === '#atproto_pds' || s.id === `${did}#atproto_pds`);
  const url = svc?.serviceEndpoint?.replace(/\/$/, '');
  pdsCache.set(did, url);
  return url;
}

function parseAtUri(uri) {
  const m = /^at:\/\/([^/]+)\/([^/]+)\/([^/?#]+)$/.exec(uri);
  return m ? { did: m[1], collection: m[2], rkey: m[3] } : null;
}

async function getRecord(uri) {
  const p = parseAtUri(uri);
  if (!p) return { status: 400 };
  const pds = await pdsOf(p.did);
  if (!pds) return { status: 404 };
  const r = await fetch(`${pds}/xrpc/com.atproto.repo.getRecord?${new URLSearchParams({ repo: p.did, collection: p.collection, rkey: p.rkey })}`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) return { status: r.status };
  return { status: 200, value: (await r.json()).value };
}

const joinUrl = (base, path) => (path ? `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}` : base.replace(/\/+$/, ''));

async function text(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'follow', headers: { 'user-agent': 'TsudoiSeeds/0.1 (+standard.site AppView)' } });
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
}

async function verify(uri, rec) {
  try {
    let base = rec.site;
    let pubUri;
    if (rec.site.startsWith('at://')) {
      pubUri = rec.site;
      const pub = await getRecord(rec.site);
      if (pub.status !== 200 || typeof pub.value?.url !== 'string') return 'unknown';
      base = pub.value.url;
    }
    if (!/^https?:\/\//.test(base)) return 'unknown';
    const html = await text(joinUrl(base, rec.path));
    if (html) {
      const tag = /<link\b[^>]*\brel=["']site\.standard\.document["'][^>]*>/i.exec(html)?.[0];
      const href = tag && /\bhref=["']([^"']+)["']/i.exec(tag)?.[1];
      if (href) return href === uri ? 'verified' : 'mismatch';
    }
    if (pubUri) {
      const u = new URL(base);
      const wk = await text(`${u.origin}/.well-known/site.standard.publication${u.pathname.replace(/\/+$/, '')}`);
      if (wk !== null) return wk.trim() === pubUri ? 'verified' : 'mismatch';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

// ---------------------------------------------------------------- main

const prev = await loadPrev(args.prev);
const nowUs = Date.now() * 1000;
const docs = new Map((prev?.docs ?? []).map((d) => [d.uri, d]));
const gaps = [...(prev?.gaps ?? [])];
const startUs = prev?.cursor ?? nowUs - BOOTSTRAP_HOURS * 3600e6;
if (!prev) gaps.push({ from: '(start)', to: new Date(startUs / 1000).toISOString() });

const touched = new Map(); // uri -> record|null
const res = await consume(startUs, nowUs, (e) => {
  const uri = `at://${e.did}/${e.commit.collection}/${e.commit.rkey}`;
  if (e.commit.operation === 'delete') return touched.set(uri, null);
  const rec = e.commit.record;
  if (!valid(rec)) return;
  touched.set(uri, isOptedIn(rec) ? rec : null);
});
if (res.firstUs && res.firstUs - startUs > GAP_TOLERANCE_US) {
  gaps.push({ from: new Date(startUs / 1000).toISOString(), to: new Date(res.firstUs / 1000).toISOString() });
}
log(`jetstream: ${res.events} events, ${res.reason}, covered ${((res.lastUs - startUs) / 3.6e9).toFixed(2)}h`);

let added = 0;
let removed = 0;
for (const [uri, rec] of touched) {
  if (rec === null) {
    if (docs.delete(uri)) removed++;
    continue;
  }
  const verified = await verify(uri, rec);
  if (!docs.has(uri)) added++;
  docs.set(uri, { uri, verified, checkedAt: new Date().toISOString() });
}

// 既存 seed の存在確認（古いものから一部ずつ）。消えた・タグを外した記事を落とす
const toCheck = [...docs.values()].filter((d) => !touched.has(d.uri)).sort((a, b) => (a.checkedAt ?? '').localeCompare(b.checkedAt ?? '')).slice(0, RECHECK_PER_RUN);
for (const d of toCheck) {
  try {
    const r = await getRecord(d.uri);
    if (r.status === 400 || r.status === 404 || (r.status === 200 && !isOptedIn(r.value))) {
      docs.delete(d.uri);
      removed++;
    } else if (r.status === 200) d.checkedAt = new Date().toISOString();
  } catch {
    /* ネットワーク失敗は次回 */
  }
}

const out = {
  version: 1,
  updatedAt: new Date().toISOString(),
  cursor: res.lastUs,
  docs: [...docs.values()].sort((a, b) => a.uri.localeCompare(b.uri)),
  gaps: gaps.slice(-20),
};
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out, null, 1) + '\n');
log(`seeds: ${out.docs.length} docs (+${added} / -${removed}) → ${OUT}`);
// /MAGI
