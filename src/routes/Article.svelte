<!-- MAGI -->
<script lang="ts">
  import { store } from '../lib/store.svelte';
  import { href } from '../lib/router.svelte';
  import { excerpt } from '../lib/domain/normalize';
  import { recommenderWeight } from '../lib/domain/ranking';
  import { parseAtUri } from '../lib/atproto/uri';
  import { relTime, shortDid } from '../lib/format';
  import Badge from '../components/Badge.svelte';

  let { uri }: { uri: string } = $props();
  const doc = $derived(store.docs.get(uri));
  const scored = $derived(store.scored.find((s) => s.doc.uri === uri));
  const eng = $derived(store.engagement.get(uri));
  const url = $derived(doc ? store.canonical(doc) : undefined);
  const pub = $derived(doc?.pubUri ? store.pubs.get(doc.pubUri) : undefined);
  const author = $derived(doc ? store.author(doc.did) : undefined);
  const verification = $derived(store.verification.get(uri));

  $effect(() => {
    const p = parseAtUri(uri);
    if (!doc && p) void store.refreshAuthors([p.did]);
  });
  $effect(() => {
    if (doc && pub !== undefined) void store.verify(doc);
  });
</script>

{#if !doc}
  <p class="empty">{store.status.phase ? `${store.status.phase}…` : 'この記事は見つかりませんでした（削除されたか、Tsudoi タグが外された可能性があります）。'}</p>
{:else}
  <article class="article">
    <h1 class="page-title">{doc.title}</h1>
    <div class="card-meta">
      <a class="author" href={href.author(doc.did)}>
        {#if author?.avatar}<img src={author.avatar} alt="" width="20" height="20" />{/if}{author?.displayName || author?.handle || shortDid(doc.did)}
      </a>
      {#if pub}<span class="muted">· {pub.name}</span>{/if}
      <span class="muted">· {new Date(doc.publishedAt).toLocaleString('ja-JP')}（{relTime(doc.publishedAt)}）</span>
      {#if doc.updatedAt}<span class="muted">· 更新 {relTime(doc.updatedAt)}</span>{/if}
    </div>

    <div class="card-foot">
      <Badge declaration={doc.declaration} />
      {#each doc.tags as t (t)}<a class="tag" href={href.tag(t)}>#{t}</a>{/each}
    </div>

    {#if excerpt(doc, 400)}<blockquote class="excerpt-long">{excerpt(doc, 400)}</blockquote>{/if}
    <p class="muted small">Tsudoi は本文を表示しません。続きは著者のサイトで読んでください。</p>

    {#if url}
      <a class="button primary" href={url} target="_blank" rel="noopener">原文を読む ↗</a>
      <div class="verify verify-{verification ?? 'pending'}">
        {#if verification === 'verified'}✓ 検証済み：canonical URL が この記録（at-uri）を指しています
        {:else if verification === 'mismatch'}⚠ 不一致：canonical URL 側が別の記録を指しています
        {:else if verification === 'unknown'}… 未検証：サイト側の .well-known / link rel をブラウザから確認できませんでした（CORS 等）
        {:else}検証中…{/if}
      </div>
    {:else}
      <p class="muted">canonical URL を組み立てられませんでした（publication を取得中か、site が不正です）。</p>
    {/if}

    {#if doc.repoLinks.length}
      <h2>コード</h2>
      <ul class="repo-links">{#each doc.repoLinks as r (r)}<li><a href={r} target="_blank" rel="noopener">{r.replace(/^https?:\/\//, '')}</a></li>{/each}</ul>
    {/if}

    <h2>評価の内訳</h2>
    <table class="breakdown">
      <tbody>
        <tr><th>推薦</th><td>{scored?.recommends ?? 0}</td><td class="muted">site.standard.graph.recommend（自己推薦を除く）</td></tr>
        <tr><th>購読</th><td>{doc.pubUri ? (store.pubSubs.get(doc.pubUri) ?? 0) : '—'}</td><td class="muted">publication の site.standard.graph.subscription</td></tr>
        <tr><th>Bluesky 言及</th><td>{eng?.mentions ?? 0}</td><td class="muted">at-uri と canonical URL への投稿（distinct アカウント）</td></tr>
        <tr><th>既読</th><td>{eng?.reads ?? 0}</td><td class="muted">Standard Reader 等</td></tr>
        <tr><th>エンジニア判定</th><td>{scored?.eng ?? 0} / 5</td><td class="muted">タグ・リポジトリリンク・コードブロック・許可リスト</td></tr>
        <tr><th>点数</th><td>{scored?.points.toFixed(2) ?? '—'}</td><td class="muted">{scored ? '' : 'シンジケーション判定で除外中'}</td></tr>
      </tbody>
    </table>
    {#if eng?.recommenders.length}
      <details>
        <summary>推薦者と重み（{eng.recommenders.length}）</summary>
        <ul class="recommenders">
          {#each eng.recommenders as r (r)}
            <li>
              <a href={href.author(r)}>{store.author(r)?.handle ?? shortDid(r)}</a>
              <span class="muted">{r === doc.did ? '自己推薦（除外）' : `重み ${recommenderWeight(store.ages.get(r), store.authors.has(r)).toFixed(2)}`}</span>
            </li>
          {/each}
        </ul>
      </details>
    {/if}
    <h2>著者の方へ</h2>
    <p class="muted small">
      編集は書いたエディタで行ってください{#if doc.contentType === 'pub.leaflet.content'}（この記事は <a href="https://leaflet.pub" target="_blank" rel="noopener">Leaflet</a> で書かれています）{/if}。
      Tsudoi から外すには <code>tsudoi</code> タグを外すか記事を消します。<a href={href.write()}>詳しく</a>
    </p>
    <p class="muted small"><code>{doc.uri}</code></p>
  </article>
{/if}
<!-- /MAGI -->
