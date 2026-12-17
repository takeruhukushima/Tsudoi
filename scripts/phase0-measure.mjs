// MAGI
// Phase 0: Jetstream から site.standard.* を一定時間流し、流量・形式・シンジケーション比率を測る。
// usage: node scripts/phase0-measure.mjs [seconds=120] [cursorHoursAgo=0]
const seconds = Number(process.argv[2] ?? 120);
const hoursAgo = Number(process.argv[3] ?? 0);
const params = new URLSearchParams();
for (const c of ['site.standard.document', 'site.standard.publication', 'site.standard.graph.recommend', 'site.standard.graph.subscription']) params.append('wantedCollections', c);
if (hoursAgo > 0) params.set('cursor', String((Date.now() - hoursAgo * 3600e3) * 1000));
const url = `wss://jetstream2.us-east.bsky.network/subscribe?${params}`;
const s = { kinds: {}, firstUs: 0, lastUs: 0, events: 0, bytes: 0, byCollection: {}, byOp: {}, siteAtUri: 0, siteHttps: 0, siteOther: 0, hosts: {}, dids: new Set(), withTags: 0, tsudoi: 0, withLabels: 0, labelVals: {}, withText: 0, textBytes: 0, contentTypes: {} };
const ws = new WebSocket(url);
ws.onmessage = (m) => {
  const raw = typeof m.data === 'string' ? m.data : '';
  s.events++; s.bytes += raw.length;
  const e = JSON.parse(raw);
  s.kinds[e.kind] = (s.kinds[e.kind] ?? 0) + 1;
  if (!s.firstUs) s.firstUs = e.time_us; s.lastUs = e.time_us;
  if (e.kind !== 'commit') return;
  const { collection, operation, record } = e.commit;
  s.byCollection[collection] = (s.byCollection[collection] ?? 0) + 1;
  s.byOp[operation] = (s.byOp[operation] ?? 0) + 1;
  if (collection !== 'site.standard.document' || !record) return;
  s.dids.add(e.did);
  const site = String(record.site ?? '');
  if (site.startsWith('at://')) s.siteAtUri++;
  else if (site.startsWith('http')) { s.siteHttps++; try { const h = new URL(site).host; s.hosts[h] = (s.hosts[h] ?? 0) + 1; } catch {} }
  else s.siteOther++;
  if (Array.isArray(record.tags) && record.tags.length) {
    s.withTags++;
    if (record.tags.some((t) => String(t).toLowerCase() === 'tsudoi')) s.tsudoi++;
  }
  const lv = record.labels?.values;
  if (Array.isArray(lv) && lv.length) { s.withLabels++; for (const v of lv) s.labelVals[v.val] = (s.labelVals[v.val] ?? 0) + 1; }
  if (record.textContent) { s.withText++; s.textBytes += record.textContent.length; }
  const ct = record.content?.$type; if (ct) s.contentTypes[ct] = (s.contentTypes[ct] ?? 0) + 1;
};
ws.onerror = (e) => { console.error('ws error', e.message ?? e); };
setTimeout(() => {
  ws.close();
  const top = (o, n = 15) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
  const docs = s.byCollection['site.standard.document'] ?? 0;
  console.log(JSON.stringify({
    seconds, replayFromHoursAgo: hoursAgo, kinds: s.kinds, streamHoursCovered: +((s.lastUs - s.firstUs) / 3.6e9).toFixed(2), events: s.events, MB: +(s.bytes / 1e6).toFixed(2),
    perDayExtrapolated: { events: Math.round(s.events / seconds * 86400), MB: Math.round(s.bytes / seconds * 86400 / 1e6) },
    byCollection: s.byCollection, byOp: s.byOp, documentAuthors: s.dids.size,
    site: { atUri: s.siteAtUri, https: s.siteHttps, other: s.siteOther },
    topHttpsHosts: top(s.hosts), withTags: s.withTags, tsudoiTagged: s.tsudoi,
    withSelfLabels: s.withLabels, labelVals: s.labelVals, withTextContent: s.withText,
    avgTextKB: s.withText ? +(s.textBytes / s.withText / 1e3).toFixed(1) : 0, contentTypes: top(s.contentTypes, 8), docs,
  }, null, 1));
  process.exit(0);
}, seconds * 1000);
// /MAGI
