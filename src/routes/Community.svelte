<!-- MAGI -->
<script lang="ts">
  import PageHeader from '../components/PageHeader.svelte';
</script>
<PageHeader eyebrow="Community" title="通報・labeler・議論">MVP ではモデレーションを実装していません。申告バッジと部屋フィルターだけです。</PageHeader>
<h2>これからの予定</h2>
<ul>
  <li>軽量 labeler：機械が判断できる事実だけを自動でラベルにします（未申告、bot なのに human と申告している矛盾、来歴なし。申告を直したらラベルは自動で取り消し）。</li>
  <li>通報は「AIで作ったこと」ではなく「申告が嘘であること」が対象です。重み付けして閾値を超えたら暫定ラベルを出し、根拠を公開します。</li>
  <li>著者が反論したときだけ、コミュニティのモデレーターが再判断します。モデレーターがいないときは「係争中」の表示に留めます。</li>
  <li>Tsudoi の運営者は仕組みを作るだけで、裁く人にはなりません。AI 検出器・LLM 判定は使いません。</li>
</ul>
<!-- /MAGI -->
