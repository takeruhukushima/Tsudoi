<!-- MAGI -->
<script lang="ts">
  import { inRoom } from '../lib/domain/authorship';
  import type { Scored } from '../lib/domain/ranking';
  import { roomState } from '../lib/router.svelte';
  import { store } from '../lib/store.svelte';
  import ArticleCard from './ArticleCard.svelte';

  let { items, ranked = false, empty = '記事がまだありません。', pageSize = 30 }: { items: Scored[]; ranked?: boolean; empty?: string; pageSize?: number } =
    $props();
  let shown = $state(30);
  $effect(() => {
    shown = pageSize;
  });
  const filtered = $derived(items.filter((s) => inRoom(s.doc.declaration.kind, roomState.room)));
</script>

{#if filtered.length === 0}
  <div class="empty">
    {#if store.status.phase}<p>{store.status.phase}…</p>{:else}<p>{empty}</p>{/if}
    {#if roomState.room !== 'all' && items.length > 0}<p class="muted">この部屋の申告がある記事はありません（全体では {items.length} 件）。</p>{/if}
  </div>
{:else}
  <div class="list">
    {#each filtered.slice(0, shown) as item, i (item.doc.uri)}
      <ArticleCard {item} rank={ranked ? i + 1 : undefined} />
    {/each}
  </div>
  {#if filtered.length > shown}
    <button class="more" onclick={() => (shown += pageSize)}>もっと見る（残り {filtered.length - shown} 件）</button>
  {/if}
{/if}
<!-- /MAGI -->
