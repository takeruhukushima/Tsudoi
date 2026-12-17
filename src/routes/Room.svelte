<!-- MAGI -->
<script lang="ts">
  import { ROOMS, type Room } from '../lib/domain/authorship';
  import { roomState } from '../lib/router.svelte';
  import PageHeader from '../components/PageHeader.svelte';
  import Home from './Home.svelte';
  let { room }: { room: Room } = $props();
  $effect(() => {
    if (ROOMS.some((r) => r.id === room)) roomState.set(room);
  });
  const info = $derived(ROOMS.find((r) => r.id === room));
</script>

<PageHeader eyebrow="Room" title="{info?.label ?? room} の部屋">
  {info?.hint}。申告は著者の自己申告です。通報の対象は「AIで作ったこと」ではなく「申告が嘘であること」です。
</PageHeader>
<Home tab="trend" heading={false} />
<!-- /MAGI -->
