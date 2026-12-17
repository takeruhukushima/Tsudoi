<!-- MAGI -->
<script lang="ts">
  import PageHeader from '../components/PageHeader.svelte';
  import { DECLARATIONS } from '../config/site';
  import { BADGE } from '../lib/domain/authorship';
  import { store } from '../lib/store.svelte';
  import Badge from '../components/Badge.svelte';
  import type { Authorship } from '../lib/types';
  const kinds: Authorship[] = ['human', 'human-with-ai', 'ai', 'undeclared', 'conflict'];
  const counts = $derived.by(() => {
    const m = new Map<Authorship, number>();
    for (const s of store.scored) m.set(s.doc.declaration.kind, (m.get(s.doc.declaration.kind) ?? 0) + 1);
    return m;
  });
</script>

<PageHeader eyebrow="Declaration" title="申告バッジ">
  記事ごとに「誰が書いたか」を著者が自己申告します。Tsudoi は申告を表示して部屋で分けるだけで、AI 検出器や LLM による判定はしません。
  AI が書いた記事は何も悪くありません。問題になるのは申告が嘘であることだけです。
</PageHeader>

<table class="breakdown">
  <thead><tr><th>バッジ</th><th>意味</th><th>件数</th></tr></thead>
  <tbody>
    {#each kinds as k (k)}
      <tr>
        <td><Badge declaration={{ kind: k, source: 'none', tagsDisagree: false, values: [] }} /></td>
        <td>{BADGE[k].title}</td>
        <td>{counts.get(k) ?? 0}</td>
      </tr>
    {/each}
  </tbody>
</table>

<h2>申告のしかた</h2>
<p>記事のタグに、次のどれかをひとつ付けます。大文字小文字、<code>#</code>、空白・ハイフン・アンダースコアの違いは問いません（<code>Human_with_AI</code> も <code>human-with-ai</code> も同じ）。</p>
<ul>{#each DECLARATIONS as d (d.key)}<li><code>{d.tag}</code></li>{/each}</ul>
<ul>
  <li>selfLabels（<code>labels</code>）を書けるエディタでは <code>human</code>／<code>human-with-ai</code>／<code>ai</code> も読みます。tags と食い違う場合は labels を優先し、バッジに印（*）を付けます。</li>
  <li>申告を2つ以上付けると「申告矛盾」になり、どちらかを選びません。たとえば <code>human</code> と <code>ai</code> を両方付けると矛盾です。</li>
  <li>申告タグと <code>Tsudoi</code> タグは予約タグなので、通常のタグ一覧・タグ検索には出しません。AI が話題の記事に <code>ai</code> タグを付けると「AI が書いた」扱いになる点に注意してください。</li>
</ul>
<!-- /MAGI -->
