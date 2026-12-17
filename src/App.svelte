<!-- MAGI -->
<script lang="ts">
  import { onMount } from 'svelte';
  import { store } from './lib/store.svelte';
  import { href, router } from './lib/router.svelte';
  import type { Room as RoomId } from './lib/domain/authorship';
  import Landing from './routes/Landing.svelte';
  import Home from './routes/Home.svelte';
  import Ranking from './routes/Ranking.svelte';
  import Room from './routes/Room.svelte';
  import Tags from './routes/Tags.svelte';
  import Tag from './routes/Tag.svelte';
  import Author from './routes/Author.svelte';
  import Search from './routes/Search.svelte';
  import Article from './routes/Article.svelte';
  import Git from './routes/Git.svelte';
  import Badges from './routes/Badges.svelte';
  import Community from './routes/Community.svelte';
  import About from './routes/About.svelte';
  import Write from './routes/Write.svelte';

  onMount(() => {
    void store.start();
    return () => store.stopLive();
  });
  const p = $derived(router.route.path);
  const landing = $derived(p.length === 0);
  const section = $derived(p[0] ?? '');
  const NAV = [
    { id: 'trend', label: 'トレンド', href: href.trend(), match: ['trend', 'room'] },
    { id: 'new', label: '新着', href: href.latest(), match: ['new'] },
    { id: 'ranking', label: 'ランキング', href: href.ranking(), match: ['ranking'] },
    { id: 'tags', label: 'タグ', href: href.tags(), match: ['tags', 'tag'] },
    { id: 'search', label: '検索', href: href.search(), match: ['search'] },
  ];
</script>

<header class="site-header" class:on-hero={landing}>
  <a class="brand" href={href.home()} aria-label="Tsudoi トップ">
    <span class="brand-mark" aria-hidden="true">集</span><span class="brand-name">Tsudoi</span>
  </a>
  <nav class="main-nav" aria-label="メイン">
    {#each NAV as n (n.id)}
      <a href={n.href} class:active={n.match.includes(section)} aria-current={n.match.includes(section) ? 'page' : undefined}>{n.label}</a>
    {/each}
  </nav>
  <div class="header-right">
    {#if !landing}
      <span class="live-pill live-{store.live}" title="Jetstream ライブ購読"><span class="live-dot"></span>{store.live === 'live' ? 'LIVE' : store.live === 'connecting' ? '接続中' : 'OFFLINE'}</span>
    {/if}
    <a class="btn btn-small btn-primary" href={href.write()}>書く</a>
  </div>
</header>

{#if store.status.phase && !landing}
  <div class="statusbar" role="status">
    <span>{store.status.phase}{#if store.status.total}　{store.status.done}/{store.status.total}{/if}</span>
    <span class="statusbar-track"><span class="statusbar-fill" style="width: {store.status.total ? (store.status.done / store.status.total) * 100 : 30}%" class:indeterminate={!store.status.total}></span></span>
  </div>
{/if}
{#if store.error}<div class="error" role="alert">{store.error} <button class="link" onclick={() => (store.error = null)}>閉じる</button></div>{/if}

{#if landing}
  <Landing />
{:else}
  <main class="container">
    {#if p[0] === 'trend'}<Home tab="trend" />
    {:else if p[0] === 'new'}<Home tab="new" />
    {:else if p[0] === 'ranking'}<Ranking />
    {:else if p[0] === 'room' && p[1]}<Room room={p[1] as RoomId} />
    {:else if p[0] === 'tags'}<Tags />
    {:else if p[0] === 'tag' && p[1]}<Tag tag={p[1]} />
    {:else if p[0] === 'author' && p[1]}<Author did={p[1]} />
    {:else if p[0] === 'search'}<Search />
    {:else if p[0] === 'a' && p[1]}<Article uri={p[1]} />
    {:else if p[0] === 'git'}<Git />
    {:else if p[0] === 'badges'}<Badges />
    {:else if p[0] === 'community'}<Community />
    {:else if p[0] === 'about'}<About />
    {:else if p[0] === 'write'}<Write />
    {:else}<p class="empty">ページが見つかりません。<a href={href.home()}>トップへ</a></p>
    {/if}
  </main>

  <footer class="site-footer">
    <div class="footer-inner">
      <div>
        <a class="brand" href={href.home()}><span class="brand-mark" aria-hidden="true">集</span><span class="brand-name">Tsudoi</span></a>
        <p class="muted small">記事は著者の PDS に残ります。Tsudoi は索引も本文も持たず、見つけて並べるだけです。</p>
      </div>
      <nav class="footer-nav" aria-label="フッター">
        <a href={href.write()}>書く・載せる</a>
        <a href={href.badges()}>申告バッジ</a>
        <a href={href.git()}>GitHub／Tangled</a>
        <a href={href.community()}>通報・議論</a>
        <a href={href.about()}>について</a>
      </nav>
    </div>
  </footer>
{/if}
<!-- /MAGI -->
