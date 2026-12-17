<!-- MAGI -->
<script lang="ts">
  // トップはヒーローだけ。ジオラマの象徴オブジェクトが各ページへの入口
  import { store } from '../lib/store.svelte';
  import { href } from '../lib/router.svelte';
  import { HERO } from '../config/hero';
  import Hero from '../components/Hero.svelte';
</script>

<section class="landing">
  <div class="landing-backdrop" style="background-image: url({HERO.image})" aria-hidden="true"></div>
  <Hero />
  <div class="landing-copy">
    <p class="eyebrow">Standard.site · エンジニアブログ</p>
    <h1 class="landing-title">Tsudoi <span class="ja">集い</span></h1>
    <p class="landing-lead">記事は自分のもの、<br />発見と評価はコミュニティのもの。</p>
    <div class="landing-actions">
      <a class="btn btn-primary" href={href.trend()}>トレンドを見る</a>
      <a class="btn btn-ghost" href={href.write()}>Leaflet で書く</a>
    </div>
  </div>
  <div class="landing-foot">
    <span class="live-pill live-{store.live}"><span class="live-dot"></span>{store.live === 'live' ? 'LIVE' : store.live === 'connecting' ? '接続中' : 'OFFLINE'}</span>
    <span>{store.docs.size} 記事 · {store.authors.size} 著者</span>
    <span class="hint">部屋の中のモノに触れると、そのページへ進みます</span>
  </div>
</section>
<!-- /MAGI -->
