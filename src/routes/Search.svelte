<!-- MAGI -->
<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { href, router } from '../lib/router.svelte';
  import ArticleList from '../components/ArticleList.svelte';
  import FilterBar from '../components/FilterBar.svelte';
  import PageHeader from '../components/PageHeader.svelte';

  let q = $state(router.route.query.get('q') ?? '');
  const terms = $derived(q.toLowerCase().split(/\s+/).filter(Boolean));
  const items = $derived.by(() => {
    if (terms.length === 0) return [];
    const out = [];
    for (const s of store.scored) {
      const d = s.doc;
      const hay = `${d.title}\n${d.description ?? ''}\n${d.tags.join(' ')}\n${d.text}`.toLowerCase();
      if (!terms.every((t) => hay.includes(t))) continue;
      const titleHits = terms.filter((t) => d.title.toLowerCase().includes(t)).length;
      out.push({ s, rel: titleHits * 2 + s.trend });
    }
    return out.sort((a, b) => b.rel - a.rel).map((x) => x.s);
  });
</script>

<PageHeader eyebrow="Search" title="検索" />
<form
  class="search"
  role="search"
  onsubmit={(e) => {
    e.preventDefault();
    history.replaceState(null, '', href.search(q));
  }}
>
  <input bind:value={q} type="search" placeholder="タイトル・タグ・本文（取得済みの範囲）" aria-label="検索語" />
</form>
<p class="muted small">検索はこのブラウザが取得済みの {store.docs.size} 件の中だけです（索引サーバーは持っていません）。</p>
{#if terms.length}
  <FilterBar lens={false} />
  <p class="muted small">{items.length} 件</p>
  <ArticleList {items} empty="見つかりませんでした。" />
{/if}
<!-- /MAGI -->
