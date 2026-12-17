<!-- MAGI -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import RoomFilter from './RoomFilter.svelte';
  import LensPicker from './LensPicker.svelte';
  let { tabs, lens = true }: { tabs?: Snippet; lens?: boolean } = $props();
</script>

<div class="filterbar">
  <div class="filterbar-row">
    {#if tabs}<nav class="tabs">{@render tabs()}</nav>{/if}
    <RoomFilter />
  </div>
  {#if lens}<LensPicker />{/if}
</div>
<!-- /MAGI -->
