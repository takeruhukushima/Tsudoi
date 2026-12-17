<!-- MAGI -->
<script lang="ts">
  import { ROOMS } from '../lib/domain/authorship';
  import { roomState } from '../lib/router.svelte';
</script>

<div class="segmented" role="radiogroup" aria-label="部屋フィルター">
  {#each ROOMS as r (r.id)}
    <button role="radio" aria-checked={roomState.room === r.id} class:active={roomState.room === r.id} title={r.hint} onclick={() => roomState.set(r.id)}>
      {r.label}
    </button>
  {/each}
</div>
<!-- /MAGI -->
