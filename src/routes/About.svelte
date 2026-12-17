<!-- MAGI -->
<script lang="ts">
  import PageHeader from '../components/PageHeader.svelte';
  import { ALLOWLIST, OPT_IN_TAG } from '../config/site';
  import { store } from '../lib/store.svelte';
</script>

<PageHeader eyebrow="About" title="Tsudoi について">記事は自分のもの、発見と評価はコミュニティのもの。Standard.site（AT Protocol）のエンジニアブログ向け AppView です。</PageHeader>

<h2>記事を載せるには（<a href="#/write">詳しく</a>）</h2>
<ol>
  <li><a href="https://leaflet.pub" target="_blank" rel="noopener">Leaflet</a>・pckt・Offprint など、<code>site.standard.document</code> を書き出すエディタで記事を書く</li>
  <li>タグに <code>{OPT_IN_TAG}</code> を付ける（大文字小文字は問いません）。これがオプトインです</li>
  <li>任意：タグで申告（<code>human</code>／<code>human with ai</code>／<code>ai</code>）。<a href="#/badges">申告バッジ</a>を参照</li>
</ol>

<h2>しくみ</h2>
<ul>
  <li>Tsudoi は索引 DB を持たず、あなたのブラウザが著者の PDS から直接読みます。ログインはありません。</li>
  <li>新着はページを開いている間、Jetstream でライブに拾います。過去の記事は著者ごとの listRecords で補います。</li>
  <li>推薦・購読・Bluesky での言及は Constellation（公開の backlinks 集計）で数えます。</li>
  <li>記事を消すかタグを外せば、次の取得で Tsudoi からも消えます。</li>
  <li>取得したデータはこのブラウザの IndexedDB にだけキャッシュされます。</li>
</ul>

<h2>このブラウザの状態</h2>
<table class="breakdown">
  <tbody>
    <tr><th>取得済みの記事</th><td>{store.docs.size}</td></tr>
    <tr><th>著者</th><td>{store.authors.size}</td></tr>
    <tr><th>publication</th><td>{store.pubs.size}</td></tr>
    <tr><th>seed</th><td>{store.seedsInfo ? `${store.seedsInfo.count} 件（${new Date(store.seedsInfo.updatedAt).toLocaleString('ja-JP')} 更新）` : 'なし'}</td></tr>
    <tr><th>許可リスト</th><td>publication {ALLOWLIST.publications.length}・著者 {ALLOWLIST.dids.length}</td></tr>
    <tr><th>ライブ</th><td>{store.live}（今回 {store.liveEvents} 件反映）</td></tr>
  </tbody>
</table>
<p>
  <button onclick={() => store.refresh(true)} disabled={!!store.status.phase}>すべて取り直す</button>
  <button onclick={() => store.resetCache()}>キャッシュを消す</button>
</p>
<!-- /MAGI -->
