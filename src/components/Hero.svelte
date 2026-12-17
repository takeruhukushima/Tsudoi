<!-- MAGI -->
<script lang="ts">
  // 2D（静止画＋ホットスポット）を常に先に出し、3D が有効で GLB が読めたら上に重ねて切り替える。
  // Three.js は動的 import なので、2D のままならページの初回表示に影響しない。
  import { onMount } from 'svelte';
  import { HERO, HOTSPOTS, type Hotspot } from '../config/hero';
  import Hero2D from './Hero2D.svelte';

  let container: HTMLDivElement;
  let ready3d = $state(false);
  let label = $state<{ h: Hotspot; x: number; y: number } | null>(null);

  function wanted(): '2d' | '3d' {
    const q = new URLSearchParams(location.search).get('hero') ?? new URLSearchParams(location.hash.split('?')[1] ?? '').get('hero');
    return q === '3d' || q === '2d' ? q : HERO.mode;
  }

  onMount(() => {
    if (wanted() !== '3d') return;
    let dispose: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      const head = await fetch(HERO.glb, { method: 'HEAD' }).catch(() => null);
      if (!head?.ok || cancelled) return;
      const { mountDiorama, webglAvailable } = await import('../lib/hero3d');
      if (!webglAvailable() || cancelled) return;
      try {
        dispose = await mountDiorama(container, {
          glb: HERO.glb,
          hotspots: HOTSPOTS,
          camera: HERO.camera,
          onHover: (h, s) => (label = h && s ? { h, x: s.x, y: s.y } : null),
          onNavigate: (h) => (location.hash = h.href.replace(/^#/, '')),
        });
        if (cancelled) dispose();
        else ready3d = true;
      } catch (e) {
        console.warn('[tsudoi] 3D hero failed, staying 2D', e);
      }
    })();
    return () => {
      cancelled = true;
      dispose?.();
    };
  });
</script>

<div class="hero-stage" style="--aspect: {HERO.aspect}">
  <div class="hero-layer" class:hidden={ready3d}><Hero2D /></div>
  <div class="hero-layer hero3d" bind:this={container} class:hidden={!ready3d}></div>
  {#if ready3d && label}
    <div class="hs-label floating" style="left: {label.x}%; top: {label.y}%"><b>{label.h.label}</b><small>{label.h.object}</small></div>
  {/if}
  {#if ready3d}
    <nav class="sr-only" aria-label="ジオラマの行き先">
      {#each HOTSPOTS as h (h.id)}<a href={h.href}>{h.label}</a>{/each}
    </nav>
  {/if}
</div>
<!-- /MAGI -->
