<!-- MAGI -->
<script lang="ts">
  import PageHeader from '../components/PageHeader.svelte';
  import { DECLARATIONS, OPT_IN_TAG } from '../config/site';
  import { href } from '../lib/router.svelte';
  let copied = $state<string | null>(null);
  async function copy(v: string) {
    await navigator.clipboard?.writeText(v);
    copied = v;
    setTimeout(() => (copied = null), 1500);
  }
</script>

<PageHeader eyebrow="Write" title="書く・載せる">
  Tsudoi に投稿フォームはありません。記事は自分のエディタで書いて、自分の PDS に置きます。Tsudoi はそれを見つけて並べるだけです。
  当面のおすすめのエディタは <a href="https://leaflet.pub" target="_blank" rel="noopener">Leaflet</a> です。
</PageHeader>

<h2>Leaflet で投稿する</h2>
<ol class="steps">
  <li>
    <a href="https://leaflet.pub" target="_blank" rel="noopener">leaflet.pub</a> を開き、Bluesky（AT Protocol）のアカウントでログインする
  </li>
  <li>publication（ブログ）を作る。publication を作ると、記事は <code>site.standard.document</code> として書き出されます</li>
  <li>記事を書く。コードブロックや GitHub／Tangled へのリンクがあると、エンジニア判定スコアが上がります</li>
  <li>
    タグに <button class="chip" onclick={() => copy(OPT_IN_TAG)}>{OPT_IN_TAG}</button> を付ける。<strong>これがオプトインです。</strong>
    このタグが無い記事は Tsudoi に載りません
  </li>
  <li>
    任意：誰が書いたかのタグをひとつ付ける（人間なら <code>human</code>、人とAIなら <code>human with ai</code>、AIなら <code>ai</code>）
    <div class="chips">
      {#each DECLARATIONS as d (d.key)}<button class="chip" onclick={() => copy(d.tag)}>{d.tag}</button>{/each}
    </div>
    {#if copied}<small class="muted">「{copied}」をコピーしました</small>{/if}
  </li>
  <li>公開する。ページを開いていれば数秒で<a href={href.latest()}>新着</a>に出ます。開いていなくても、30分以内に seed に取り込まれます</li>
</ol>

<h2>編集する・消す</h2>
<ul>
  <li>編集は Leaflet で行ってください。更新は record の update として流れ、Tsudoi は次の取得時（ライブなら即時）に反映します</li>
  <li>Tsudoi から外したいときは、<code>{OPT_IN_TAG}</code> タグを外すか記事を消してください。Tsudoi からも消えます</li>
  <li>申告を直したいときも、タグを付け替えるだけです。申告矛盾（複数の申告タグ）は、どちらかを外せば解消します</li>
  <li>Tsudoi は本文を保存も表示もしません。抜粋（description か本文の冒頭）と、あなたのサイトへのリンクだけです</li>
</ul>

<h2>Leaflet 以外</h2>
<p>
  pckt・Offprint など、<code>site.standard.document</code> を書き出すエディタならどれでも構いません。タグに <code>{OPT_IN_TAG}</code> が入っていれば拾います。
  selfLabels を書けるエディタでは <code>labels</code> に <code>human</code>／<code>human-with-ai</code>／<code>ai</code> を入れても読みます（tags と食い違ったら labels を優先します）。
  GitHub リポジトリの Markdown から GitHub Actions で発行する方法は、次の段階でテンプレートとして用意します。
</p>
<p>
  自分のサイトで <code>/.well-known/site.standard.publication</code> と <code>&lt;link rel="site.standard.document"&gt;</code> を出しておくと、記事に「検証済み」が付きます。
</p>
<!-- /MAGI -->
