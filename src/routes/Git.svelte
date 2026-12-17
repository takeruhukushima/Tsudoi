<!-- MAGI -->
<script lang="ts">
  import { store } from '../lib/store.svelte';
  import ArticleList from '../components/ArticleList.svelte';
  import FilterBar from '../components/FilterBar.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  const items = $derived(store.scored.filter((s) => s.doc.repoLinks.length > 0).sort((a, b) => b.trend - a.trend));
</script>

<PageHeader eyebrow="Code" title="GitHub／Tangled">
  本文中に GitHub や Tangled のリポジトリへのリンクがある記事です。コミットへの紐付け（再現性の固定）と、Tangled での議論との接続は次の段階で実装します。
</PageHeader>
<FilterBar lens={false} />
<ArticleList {items} empty="リポジトリへのリンクがある記事はまだありません。" />
<!-- /MAGI -->
