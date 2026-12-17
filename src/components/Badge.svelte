<!-- MAGI -->
<script lang="ts">
  import { BADGE } from '../lib/domain/authorship';
  import type { Declaration } from '../lib/types';
  let { declaration }: { declaration: Declaration } = $props();
  const b = $derived(BADGE[declaration.kind]);
  const title = $derived(
    b.title +
      (declaration.kind === 'conflict' ? `（${declaration.values.join(' / ')}）` : '') +
      (declaration.tagsDisagree ? '。tags に別の申告がありますが labels を優先しています' : ''),
  );
</script>

<span class="badge badge-{declaration.kind}" {title}><span class="badge-dot" aria-hidden="true"></span>{b.label}{#if declaration.tagsDisagree}<sup>*</sup>{/if}</span>
<!-- /MAGI -->
