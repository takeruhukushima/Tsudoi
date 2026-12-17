<!-- MAGI -->
<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { href } from '../lib/router.svelte';
  import { excerpt } from '../lib/domain/normalize';
  import { hostOf, relTime, shortDid } from '../lib/format';
  import type { Scored } from '../lib/domain/ranking';
  import Badge from './Badge.svelte';

  let { item, rank }: { item: Scored; rank?: number } = $props();
  const doc = $derived(item.doc);
  const author = $derived(store.author(doc.did));
  const url = $derived(store.canonical(doc));
  const pub = $derived(doc.pubUri ? store.pubs.get(doc.pubUri) : undefined);
  const eng = $derived(store.engagement.get(doc.uri));
  const name = $derived(author?.displayName || author?.handle || shortDid(doc.did));
</script>

<article class="item">
  {#if rank}<div class="item-rank" class:top={rank <= 3}>{rank}</div>{/if}
  <div class="item-body">
    <div class="item-meta">
      <a class="item-author" href={href.author(doc.did)}>
        {#if author?.avatar}<img src={author.avatar} alt="" width="20" height="20" loading="lazy" />{:else}<span class="avatar-fallback" aria-hidden="true">{name.slice(0, 1)}</span>{/if}
        <span>{name}</span>
      </a>
      {#if pub || url}<span class="item-source">{pub?.name ?? hostOf(url)}</span>{/if}
      <time datetime={doc.publishedAt}>{relTime(doc.publishedAt)}</time>
    </div>
    <h3 class="item-title"><a href={href.article(doc.uri)}>{doc.title}</a></h3>
    {#if excerpt(doc)}<p class="item-excerpt">{excerpt(doc, 120)}</p>{/if}
    <div class="item-foot">
      <Badge declaration={doc.declaration} />
      {#each doc.tags.slice(0, 4) as t (t)}<a class="pill" href={href.tag(t)}>{t}</a>{/each}
      <span class="item-stats">
        <span title="推薦（自己推薦を除く）"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l1.9 4 4.4.5-3.3 3 .9 4.3L8 11.1l-3.9 2.2.9-4.3-3.3-3 4.4-.5z" /></svg>{item.recommends}</span>
        {#if eng?.mentions}<span title="Bluesky での言及"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h12v8H6l-3 2.5V11H2z" /></svg>{eng.mentions}</span>{/if}
        {#if doc.repoLinks.length}<span title="リポジトリへのリンクあり"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3v10M5 5a2 2 0 1 0 0-.01M11 3a2 2 0 1 0 0 .01M11 5c0 3-6 2-6 5" fill="none" stroke-width="1.5" /></svg>repo</span>{/if}
        {#if url}<a class="item-out" href={url} target="_blank" rel="noopener" aria-label="原文を開く（{hostOf(url)}）">原文 ↗</a>{/if}
      </span>
    </div>
  </div>
</article>
<!-- /MAGI -->
