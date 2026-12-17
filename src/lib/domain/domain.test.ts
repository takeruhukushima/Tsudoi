// MAGI
import { describe, expect, it } from 'vitest';
import { inRoom, normalizeDeclaration } from './authorship';
import { canonicalUrl, findDocumentLink, wellKnownUrl } from './canonical';
import { isCurrentCachedDoc, isOptedIn, normalizeTags, toDoc, extractRepoLinks, detectCode } from './normalize';
import { hnTrend, isSyndicationLike, points, recommenderWeight, scoreAll } from './ranking';
import type { Doc, Engagement } from '../types';

describe('declaration', () => {
  it('reads human / human with ai / ai from tags, ignoring case, #, spaces, hyphens, underscores', () => {
    expect(normalizeDeclaration([], ['rust', 'Human']).kind).toBe('human');
    expect(normalizeDeclaration([], ['human with ai']).kind).toBe('human-with-ai');
    expect(normalizeDeclaration([], ['Human_with_AI']).kind).toBe('human-with-ai');
    expect(normalizeDeclaration([], ['#human-with-ai']).kind).toBe('human-with-ai');
    expect(normalizeDeclaration([], ['AI']).kind).toBe('ai');
    expect(normalizeDeclaration([], ['ai']).kind).toBe('ai');
  });
  it('old authorship-* values and look-alikes are not declarations', () => {
    expect(normalizeDeclaration([], ['authorship-human']).kind).toBe('undeclared');
    expect(normalizeDeclaration([], ['humans', 'ai-tools', 'llm']).kind).toBe('undeclared');
  });
  it('labels win over tags, but the disagreement is recorded', () => {
    expect(normalizeDeclaration(['human'], ['ai'])).toMatchObject({ kind: 'human', source: 'labels', tagsDisagree: true });
    expect(normalizeDeclaration(['human-with-ai'], [])).toMatchObject({ kind: 'human-with-ai', source: 'labels' });
  });
  it('multiple declarations are a conflict, not a pick', () => {
    expect(normalizeDeclaration([], ['human', 'AI']).kind).toBe('conflict');
    expect(normalizeDeclaration(['human', 'ai'], []).kind).toBe('conflict');
  });
  it('the same declaration written twice is not a conflict', () => {
    expect(normalizeDeclaration([], ['AI', 'ai']).kind).toBe('ai');
  });
  it('rooms', () => {
    expect(inRoom('human-with-ai', 'human')).toBe(false);
    expect(inRoom('ai', 'ai')).toBe(true);
    expect(inRoom('conflict', 'all')).toBe(true);
    expect(inRoom('undeclared', 'ai')).toBe(false);
  });
});

describe('normalize', () => {
  it('opt-in tag is case-insensitive and tolerates #', () => {
    expect(isOptedIn({ tags: ['Rust', 'Tsudoi'] })).toBe(true);
    expect(isOptedIn({ tags: ['#tsudoi'] })).toBe(true);
    expect(isOptedIn({ tags: ['tsudoi-like'] })).toBe(false);
    expect(isOptedIn({})).toBe(false);
  });
  it('reserved tags are removed from display tags', () => {
    expect(normalizeTags(['Tsudoi', 'Human', 'human with ai', 'AI', 'Rust', 'rust', 'llm', 3])).toEqual(['rust', 'llm']);
  });
  it('repo links and code detection', () => {
    expect(extractRepoLinks('see https://github.com/foo/bar.git, and https://tangled.org/@a.b/c).', '')).toEqual([
      'https://github.com/foo/bar',
      'https://tangled.org/@a.b/c',
    ]);
    expect(detectCode('', '{"$type":"pub.leaflet.blocks.code","x":1}')).toBe(true);
    expect(detectCode('plain', '{}')).toBe(false);
  });
  it('toDoc', () => {
    const d = toDoc('at://did:plc:a/site.standard.document/k', 'c', {
      site: 'at://did:plc:a/site.standard.publication/p', path: '/x', title: 'T', publishedAt: '2026-12-01T00:00:00Z',
      tags: ['tsudoi', 'Go'], labels: { values: [{ val: 'human' }] },
    })!;
    expect(d.tags).toEqual(['go']);
    expect(d.pubUri).toBe('at://did:plc:a/site.standard.publication/p');
    expect(d.declaration.kind).toBe('human');
  });
});

describe('canonical', () => {
  it('joins url and path without double slashes', () => {
    expect(canonicalUrl({ site: 'at://x', pubUri: 'at://x', path: '/a/b' }, { url: 'https://ex.com/' })).toBe('https://ex.com/a/b');
    expect(canonicalUrl({ site: 'https://ex.com/blog', path: 'p' })).toBe('https://ex.com/blog/p');
    expect(canonicalUrl({ site: 'at://x', pubUri: 'at://x' })).toBeUndefined();
  });
  it('well-known path for non-root publications', () => {
    expect(wellKnownUrl('https://ex.com/blog/')).toBe('https://ex.com/.well-known/site.standard.publication/blog');
    expect(wellKnownUrl('https://ex.com')).toBe('https://ex.com/.well-known/site.standard.publication');
  });
  it('finds link rel in html', () => {
    expect(findDocumentLink('<head><link href="at://d/site.standard.document/k" rel="site.standard.document"></head>')).toBe('at://d/site.standard.document/k');
  });
});

const base: Doc = {
  uri: 'at://did:plc:me/site.standard.document/1', did: 'did:plc:me', rkey: '1', site: 'at://did:plc:me/site.standard.publication/p',
  pubUri: 'at://did:plc:me/site.standard.publication/p', title: 't', text: '', publishedAt: '2026-12-17T00:00:00Z', tags: [],
  declaration: { kind: 'undeclared', source: 'none', tagsDisagree: false, values: [] }, repoLinks: [], hasCode: false, seenAt: 0, optIn: 'tsudoi',
};
const now = Date.parse('2026-12-17T10:00:00Z');

describe('ranking', () => {
  it('self recommends are excluded', () => {
    const eng: Engagement = { uri: base.uri, recommends: 1, recommenders: ['did:plc:me'], subscriptions: 0, mentions: 0, reads: 0, fetchedAt: 0 };
    const p = points(base, eng, { ages: new Map(), knownAuthors: new Set(), lens: { kind: 'global' }, now });
    expect(p.recommends).toBe(0);
    expect(p.points).toBe(0);
  });
  it('new accounts weigh less, known authors more', () => {
    expect(recommenderWeight({ did: 'x', createdAt: '2026-12-15T00:00:00Z', fetchedAt: 0 }, false, now)).toBeCloseTo(0.1);
    expect(recommenderWeight({ did: 'x', createdAt: '2020-01-01T00:00:00Z', fetchedAt: 0 }, true, now)).toBe(1);
  });
  it('HN decay prefers fresh at equal score', () => {
    expect(hnTrend(5, '2026-12-17T09:00:00Z', now)).toBeGreaterThan(hnTrend(5, '2026-12-16T09:00:00Z', now));
  });
  it('syndication-like hosts and bursts are removed', () => {
    const loose = { ...base, pubUri: undefined, site: 'https://dev.to/someone' };
    expect(isSyndicationLike(loose, new Map())).toBe(true);
    expect(isSyndicationLike(base, new Map([['did:plc:me', 50]]))).toBe(true);
    expect(scoreAll([loose, base], new Map(), { ages: new Map(), knownAuthors: new Set(), lens: { kind: 'global' }, now })).toHaveLength(1);
  });
  it('docs not picked up with the current opt-in tag are never ranked (stale cache)', () => {
    const stale = { ...base, uri: 'at://did:plc:x/site.standard.document/2', did: 'did:plc:x', optIn: 'atproto' };
    const legacy = { ...base, uri: 'at://did:plc:y/site.standard.document/3', did: 'did:plc:y', optIn: undefined as unknown as string };
    const out = scoreAll([base, stale, legacy], new Map(), { ages: new Map(), knownAuthors: new Set(), lens: { kind: 'global' }, now });
    expect(out.map((s) => s.doc.uri)).toEqual([base.uri]);
  });
  it('cached docs with an old declaration kind are treated as stale', () => {
    expect(isCurrentCachedDoc(base)).toBe(true);
    expect(isCurrentCachedDoc({ ...base, declaration: { ...base.declaration, kind: 'weai' as never } })).toBe(false);
  });
  it('toDoc records the opt-in tag only when the record carries it', () => {
    const rec = { site: 'https://ex.com', title: 'T', publishedAt: '2026-12-01T00:00:00Z' };
    expect(toDoc('at://did:plc:a/site.standard.document/k', 'c', { ...rec, tags: ['Tsudoi'] })!.optIn).toBe('tsudoi');
    expect(toDoc('at://did:plc:a/site.standard.document/k', 'c', { ...rec, tags: ['atproto'] })!.optIn).toBe('');
  });
  it('follow lens boosts recommendations from followed accounts', () => {
    const eng: Engagement = { uri: base.uri, recommends: 1, recommenders: ['did:plc:friend'], subscriptions: 0, mentions: 0, reads: 0, fetchedAt: 0 };
    const ctx = { ages: new Map(), knownAuthors: new Set<string>(), now };
    const g = points(base, eng, { ...ctx, lens: { kind: 'global' } }).points;
    const m = points(base, eng, { ...ctx, lens: { kind: 'me', follows: ['did:plc:friend'] } }).points;
    expect(m).toBeGreaterThan(g);
  });
});
// /MAGI
