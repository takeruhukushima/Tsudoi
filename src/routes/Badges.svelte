<!-- MAGI -->
<script lang="ts">
  import PageHeader from '../components/PageHeader.svelte';
  import { AUTHORSHIP_VALUES } from '../config/site';
  import { BADGE } from '../lib/domain/authorship';
  import { store } from '../lib/store.svelte';
  import Badge from '../components/Badge.svelte';
  import type { Authorship } from '../lib/types';
  const kinds: Authorship[] = ['human', 'ai-assisted', 'weai', 'ai-generated', 'undeclared', 'conflict'];
  const counts = $derived.by(() => {
    const m = new Map<Authorship, number>();
    for (const s of store.scored) m.set(s.doc.declaration.kind, (m.get(s.doc.declaration.kind) ?? 0) + 1);
    return m;
  });
</script>

<PageHeader eyebrow="Declaration" title="申告バッジ">
  記事ごとに「誰が書いたか」を著者が自己申告します。Tsudoi は申告を表示して部屋で分けるだけで、AI 検出器や LLM による判定はしません。
  ai-generated の記事は何も悪くありません。問題になるのは申告が嘘であることだけです。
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
<p>
  document レコードの <code>labels</code>（selfLabels）に次のどれかを入れるのが推奨です。エディタが selfLabels を書けない場合は、<code>tags</code>
  に同じ値を入れても読み取ります（# は付けません）。
</p>
<ul>{#each AUTHORSHIP_VALUES as v (v)}<li><code>{v}</code></li>{/each}</ul>
<ul>
  <li>labels と tags が食い違う場合は labels を優先し、食い違いをバッジに印（*）で示します。</li>
  <li>同じ場所に複数の申告がある場合は「申告矛盾」とし、どちらかを選びません。</li>
  <li>申告タグと <code>Tsudoi</code> タグは予約タグなので、通常のタグ一覧・タグ検索には出しません。</li>
  <li>human の申告には将来 Not By AI バッジ（90% ルール、自己申告・自己責任）を併記する予定です。利用規約に従って取り込みます。</li>
</ul>
<!-- /MAGI -->
