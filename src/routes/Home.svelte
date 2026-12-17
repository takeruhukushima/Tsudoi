<!-- MAGI -->
<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { href } from '../lib/router.svelte';
  import ArticleList from '../components/ArticleList.svelte';
  import FilterBar from '../components/FilterBar.svelte';
  import PageHeader from '../components/PageHeader.svelte';

  let { tab = 'trend', heading = true }: { tab?: 'trend' | 'new'; heading?: boolean } = $props();
  const items = $derived(
    tab === 'trend'
      ? [...store.scored].sort((a, b) => b.trend - a.trend)
      : [...store.scored].sort((a, b) => b.doc.publishedAt.localeCompare(a.doc.publishedAt)),
  );
</script>

{#if heading}
  <PageHeader eyebrow="Discover" title={tab === 'trend' ? 'トレンド' : '新着'}>
    {#if tab === 'trend'}推薦・購読・Bluesky での言及を新しさで割った順です。{:else}Tsudoi タグの付いた記事の新しい順です。{/if}
  </PageHeader>
{/if}

<FilterBar>
  {#snippet tabs()}
    <a href={href.trend()} class:active={tab === 'trend'} aria-current={tab === 'trend' ? 'page' : undefined}>トレンド</a>
    <a href={href.latest()} class:active={tab === 'new'} aria-current={tab === 'new' ? 'page' : undefined}>新着</a>
    <a href={href.ranking()}>ランキング</a>
  {/snippet}
</FilterBar>

<ArticleList
  {items}
  ranked={tab === 'trend'}
  empty="まだ Tsudoi タグ付きの記事が見つかっていません。Leaflet などで記事に Tsudoi タグを付けると、ここに集まります。"
/>
<!-- /MAGI -->
