<!-- MAGI -->
<script lang="ts">
  import { ENGINEERING_TAGS } from '../config/site';
  import { store } from '../lib/store.svelte';
  import { href } from '../lib/router.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  const counts = $derived.by(() => {
    const m = new Map<string, number>();
    for (const s of store.scored) for (const t of s.doc.tags) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  });
  const max = $derived(Math.max(1, ...counts.map((c) => c[1])));
</script>

<PageHeader eyebrow="Tags" title="タグ">取得済みの記事のタグです。<code>Tsudoi</code> と申告タグ（human／human with ai／ai）は予約タグなので出していません。</PageHeader>
{#if counts.length === 0}
  <p class="empty">{store.status.phase ? `${store.status.phase}…` : 'タグはまだありません。'}</p>
{:else}
  <div class="tagcloud">
    {#each counts as [t, n] (t)}
      <a href={href.tag(t)} class="tag" class:eng={ENGINEERING_TAGS.has(t)} style="font-size: {0.85 + (n / max) * 0.9}rem">#{t} <small>{n}</small></a>
    {/each}
  </div>
{/if}
<!-- /MAGI -->
