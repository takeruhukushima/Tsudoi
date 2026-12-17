<!-- MAGI -->
<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { shortDid } from '../lib/format';
  import ArticleList from '../components/ArticleList.svelte';
  import FilterBar from '../components/FilterBar.svelte';
  let { did }: { did: string } = $props();
  const p = $derived(store.author(did));
  const items = $derived(store.scored.filter((s) => s.doc.did === did).sort((a, b) => b.doc.publishedAt.localeCompare(a.doc.publishedAt)));
  const pubs = $derived([...new Set(items.map((s) => s.doc.pubUri).filter((u): u is string => !!u))].map((u) => store.pubs.get(u)).filter((x) => !!x));
  $effect(() => {
    // 未知の著者でも、ページを開いたらその場で PDS を見にいく
    void store.refreshAuthors([did]).then(() => store.fillProfiles([did]));
  });
</script>

<header class="author-head">
  {#if p?.avatar}<img src={p.avatar} alt="" width="56" height="56" />{/if}
  <div>
    <h1 class="page-title">{p?.displayName || p?.handle || shortDid(did)}</h1>
    <div class="muted">
      {#if p?.handle}<a href="https://bsky.app/profile/{p.handle}" target="_blank" rel="noopener">@{p.handle}</a> · {/if}<code>{did}</code>
    </div>
    {#if pubs.length}<div class="muted">publication: {#each pubs as pub, i (pub.uri)}{i ? '、' : ''}<a href={pub.url} target="_blank" rel="noopener">{pub.name}</a>{/each}</div>{/if}
  </div>
</header>
<FilterBar lens={false} />
<p class="muted small">Tsudoi タグ付き {items.length} 件・新しい順</p>
<ArticleList {items} empty="この著者の Tsudoi タグ付き記事はまだありません。" />
<!-- /MAGI -->
