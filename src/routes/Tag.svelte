<!-- MAGI -->
<script lang="ts">
  import { store } from '../lib/store.svelte';
  import ArticleList from '../components/ArticleList.svelte';
  import FilterBar from '../components/FilterBar.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  let { tag }: { tag: string } = $props();
  const t = $derived(tag.toLowerCase());
  const items = $derived(store.scored.filter((s) => s.doc.tags.includes(t)).sort((a, b) => b.trend - a.trend));
</script>

<PageHeader eyebrow="Tag" title="#{t}">{items.length} 件・トレンド順</PageHeader>
<FilterBar lens={false} />
<ArticleList {items} empty="このタグの記事はまだありません。" />
<!-- /MAGI -->
