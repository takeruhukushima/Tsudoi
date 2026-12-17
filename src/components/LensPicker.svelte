<!-- MAGI -->
<script lang="ts">
  import { ALLOWLIST } from '../config/site';
  import { store } from '../lib/store.svelte';
  let handle = $state(store.lens.handle ?? '');
  let open = $state(false);
  let found = $state<number | null>(null);
</script>

<div class="lens">
  <span class="muted">視点：</span>
  <div class="segmented small">
    <button class:active={store.lens.kind === 'global'} onclick={() => store.setLens('global')} title="Tsudoi タグの付いた記事すべて">全体</button>
    <button
      class:active={store.lens.kind === 'allowlist'}
      onclick={() => store.setLens('allowlist')}
      disabled={ALLOWLIST.publications.length + ALLOWLIST.dids.length === 0}
      title="許可リストの publication・著者だけ">許可リスト</button
    >
    <button class:active={store.lens.kind === 'me'} onclick={() => (open = !open)} title="あなたの購読・フォローで重み付け（ログイン不要、公開データだけを読みます）"
      >{store.lens.kind === 'me' ? `@${store.lens.handle}` : '自分の購読・フォロー'}</button
    >
  </div>
  {#if open}
    <form
      class="lens-form"
      onsubmit={(e) => {
        e.preventDefault();
        store.setLens('me', handle).then(() => (open = false));
      }}
    >
      <input bind:value={handle} placeholder="handle.bsky.social" aria-label="Bluesky ハンドル" autocomplete="off" />
      <button type="submit">適用</button>
      <small class="muted">ログインはしません。あなたの PDS の公開レコード（follow・subscription）を読むだけです。</small>
    </form>
  {/if}
  {#if store.lens.kind === 'me'}
    <small class="muted">
      フォロー {store.lens.follows?.length ?? 0} · 購読 {store.lens.subscribedPublications?.length ?? 0}
      · <button class="link" onclick={async () => (found = await store.discoverFromFollows())}>フォロー中の著者を relay から探す</button>
      {#if found !== null}（{found} 人見つかりました）{/if}
    </small>
  {/if}
</div>
<!-- /MAGI -->
