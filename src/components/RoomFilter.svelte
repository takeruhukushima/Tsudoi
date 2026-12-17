<!-- MAGI -->
<script lang="ts">
  import { ROOMS } from '../lib/domain/authorship';
  import { href, roomState, router } from '../lib/router.svelte';
  import type { Room } from '../lib/domain/authorship';

  // 部屋ページ（#/room/xxx）では URL が部屋を決める。押したら部屋ページを移動し、「混在」はトレンドへ戻る
  function choose(r: Room) {
    roomState.set(r);
    if (router.route.path[0] === 'room') location.hash = (r === 'all' ? href.trend() : href.room(r)).replace(/^#/, '');
  }
</script>

<div class="segmented" role="radiogroup" aria-label="部屋フィルター">
  {#each ROOMS as r (r.id)}
    <button role="radio" aria-checked={roomState.room === r.id} class:active={roomState.room === r.id} title={r.hint} onclick={() => choose(r.id)}>
      {r.label}
    </button>
  {/each}
</div>
<!-- /MAGI -->
