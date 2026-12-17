<!-- MAGI -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  let { eyebrow, title, children }: { eyebrow?: string; title: string; children?: Snippet } = $props();
</script>

<header class="page-head">
  {#if eyebrow}<p class="eyebrow">{eyebrow}</p>{/if}
  <h1 class="page-title">{title}</h1>
  {#if children}<div class="page-lead">{@render children()}</div>{/if}
</header>
<!-- /MAGI -->
