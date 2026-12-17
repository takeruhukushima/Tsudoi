<!-- MAGI -->
<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { href, router } from '../lib/router.svelte';
  import ArticleList from '../components/ArticleList.svelte';
  import FilterBar from '../components/FilterBar.svelte';
  import PageHeader from '../components/PageHeader.svelte';

  const PERIODS = [
    { id: '7d', label: '週間', ms: 7 * 86400e3 },
    { id: '30d', label: '月間', ms: 30 * 86400e3 },
    { id: 'all', label: '取得済みすべて', ms: Infinity },
  ];
  const period = $derived(PERIODS.find((p) => p.id === router.route.query.get('period')) ?? PERIODS[0]);
  const items = $derived(
    store.scored.filter((s) => Date.now() - Date.parse(s.doc.publishedAt) < period.ms).sort((a, b) => b.points - a.points),
  );
</script>

<PageHeader eyebrow="Ranking" title="ランキング">
  推薦だけでは並べていません。推薦（推薦者のアカウント年齢・実績で重み付け、自己推薦は除外）、publication の購読、Bluesky での言及、既読、エンジニア判定を合計した点数の順です。
</PageHeader>
<FilterBar>
  {#snippet tabs()}
    {#each PERIODS as p (p.id)}<a href={href.ranking(p.id)} class:active={p.id === period.id}>{p.label}</a>{/each}
  {/snippet}
</FilterBar>
<ArticleList {items} ranked empty="この期間の記事はまだありません。" />
<!-- /MAGI -->
