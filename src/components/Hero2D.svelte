<!-- MAGI -->
<script lang="ts">
  import { HERO, HOTSPOTS } from '../config/hero';
  let active = $state<string | null>(null);

  // スマホ：1回目のタップでラベル、2回目で遷移
  function onClick(e: MouseEvent, id: string) {
    const touch = (e as PointerEvent).pointerType === 'touch' || matchMedia('(hover: none)').matches;
    if (touch && active !== id) {
      e.preventDefault();
      active = id;
    }
  }
</script>

<div class="hero2d" class:has-active={active !== null}>
  <img src={HERO.image} alt={HERO.imageAlt} decoding="async" fetchpriority="high" />
  {#each HOTSPOTS as h, i (h.id)}
    <a
      class="hs"
      class:active={active === h.id}
      class:flip={h.y < 22}
      href={h.href}
      style="left: {h.x}%; top: {h.y}%; --i: {i}"
      aria-label="{h.label}（{h.object}）"
      onclick={(e) => onClick(e, h.id)}
      onmouseenter={() => (active = h.id)}
      onmouseleave={() => (active = null)}
      onfocus={() => (active = h.id)}
      onblur={() => (active = null)}
    >
      <span class="hs-ring" aria-hidden="true"></span>
      <span class="hs-label" aria-hidden="true"><b>{h.label}</b><small>{h.object}</small></span>
    </a>
  {/each}
</div>
<!-- /MAGI -->
