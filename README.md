<!-- MAGI -->
# Tsudoi（集い）

Standard.site で書かれたエンジニアブログを集めて並べる AppView です。Zenn の Standard.site 版にあたります。

> 記事は自分のもの、発見と評価はコミュニティのもの。

- lexicon は [standard.site](https://standard.site)（`site.standard.document` / `publication` / `graph.recommend` / `graph.subscription`）を使います
- Tsudoi が担うのは AppView の仕事だけです。具体的には、エンジニア向けのフィルター、篩い分け、ランキング、集計、トレンドです
- 執筆は [Leaflet](https://leaflet.pub) などのエディタで行います。Tsudoi に投稿フォームはありません
- **Worker なし・ログインなし・索引 DB なし**の静的サイトで、GitHub Pages に置きます。ブラウザが AT Protocol を直接読みます

## 載せ方（著者向け）

1. Leaflet などで、`site.standard.document` を書き出す記事を書く
2. **タグに `Tsudoi` を付ける**（大文字小文字は問いません）。これがオプトインで、このタグが無い記事は載りません
3. 任意：誰が書いたかをタグでひとつ申告する
   - `human`：人間が書いた
   - `human with ai`：人と AI で書いた
   - `ai`（`AI`）：AI が書いた
   大文字小文字・`#`・空白/ハイフン/アンダースコアの違いは問いません。2つ以上付けると「申告矛盾」になります。
   selfLabels（`labels`）を書けるエディタなら `human` / `human-with-ai` / `ai` も読み、tags より優先します。
   申告タグは予約タグなので、通常のタグ一覧には出ません（AI が話題の記事に `ai` を付けると「AI が書いた」扱いになります）

編集・削除は書いたエディタで行います。タグを外すか記事を消せば、Tsudoi からも消えます。

## 開発

```sh
pnpm install
pnpm dev            # http://localhost:5173/
pnpm test           # ドメインロジックのテスト（申告の正規化・篩い分け・ランキング・canonical）
pnpm check          # svelte-check
pnpm build          # dist/ に静的出力（base './' + ハッシュルーティングなので、Pages のどのパスでも動く）
pnpm measure 90 0   # Phase 0：Jetstream の流量計測（秒数、何時間前から replay するか）
pnpm seeds -- --out public/data/seeds.json --bootstrap-hours 2   # seed をローカル生成
pnpm diorama        # Blender（headless）でジオラマ GLB を再生成
```

Svelte 5、Vite、素の Three.js を使っています（React と React Three Fiber は使いません）。

## アーキテクチャ

```
ブラウザ ─┬─ Jetstream (WebSocket)            開いている間の新着・更新・削除・推薦をライブ反映
          ├─ 著者の PDS  listRecords            著者単位で Tsudoi タグ付き記事を取得（これが正：削除・タグ外しもここで反映）
          ├─ relay  listReposByCollection       レンズ「自分」で、フォロー中の standard.site 著者を探す（明示操作時のみ）
          ├─ Constellation  /links/all          推薦・購読・Bluesky 言及・既読の被リンク集計（推薦者 DID も取れる）
          ├─ plc.directory                      DID → PDS、推薦者のアカウント年齢（重み付け）
          ├─ api.bsky.app  getProfiles          ハンドル・表示名・アバター
          └─ ./data/seeds.json                  GitHub Actions が作る「Tsudoi タグ付き記事の URI 一覧」（本文なし）
              └ IndexedDB にキャッシュ（初回だけ重く、2回目から即描画）
```

- データ取得層は `src/lib/source.ts` の `DataSource` インターフェースに分けてあります。Worker（Void/D1）版へ移るときは、この実装を差し替えます。移る条件は、検索の網羅性・削除の即時反映・集計の重さのどれかが問題になったときです
- ドメインロジックは `src/lib/domain/` にあります
  - `authorship.ts`：申告の正規化（human / human with ai / ai。labels を優先し、tags も読む。矛盾したら「申告矛盾」とし、どちらかを選ばない）
  - `normalize.ts`：オプトイン判定と予約タグの除去
  - `ranking.ts`：篩い分けとランキング
  - `canonical.ts`：canonical URL と検証
- 設定（オプトインのタグ、許可リスト、重み、閾値、TTL）は `src/config/site.ts` にまとめてあります

### seed（GitHub Actions）について

ブラウザだけでは、**過去に Tsudoi タグを付けた記事を見つけられません**。理由は3つです。

- タグは Constellation の索引に入りません
- Jetstream の replay には identity イベントが絞り込めないまま混ざり、量が大きくなります（下の実測を参照）
- `listReposByCollection(site.standard.document)` は対象の repo が多すぎます

そこで `.github/workflows/pages.yml` では、30分ごとの cron で次の処理をします。

1. 前回デプロイした `/data/seeds.json` から cursor を読む
2. その cursor から Jetstream を追う（3時間分で約10秒、12時間分でも数十秒）
3. Tsudoi タグ付き document の **URI と検証結果だけ**を `seeds.json` に書き、サイトと一緒にデプロイする

状態はデプロイ物の中にだけ持つので、リポジトリへの自動コミットはしません。本文は持たず、ブラウザが毎回 PDS から取り直します。CORS が無い環境なので、`.well-known` と `link rel` による検証もここで済ませます。

seed が無くてもサイトは動きます。その場合、見えるのはライブ取得と、許可リスト・購読中の著者だけです。

## Phase 0：実測（2026-12-17）

| 項目 | 値 |
|---|---|
| ライブ（60秒） | identity 1,496 / commit 15 / account 13 件、0.34MB。document は約 13件/分 |
| replay（12時間前から90秒） | 約112万イベント・267MB。そのうち site.standard.* は約1.1万件だけ（**identity イベントは wantedCollections で絞れない**） |
| document 1.05万件の内訳 | at:// publication 872（8%）／ https loose 9,465（92%） |
| loose の上位ホスト | donmai.us 系、5news.com.hk、nyaa.si、prtimes.jp、abema 等（シンジケーションと画像掲示板） |
| tags あり | 75%。Tsudoi タグは 0 件 |
| selfLabels あり | 0 件（Leaflet の 64 件中 0 件。tags ありは 16 件） |
| 推薦（同じ期間） | 54 件 |

結論として、本体は「集めること」ではなく「除く・選ぶこと」です。そのため入口を Tsudoi タグのオプトインに絞っています。

## ランキング

- 点数 = 推薦（推薦者の重み、自己推薦は除外）×3 + log₂(1+購読)×0.5 + log₂(1+Bluesky 言及) + log₂(1+既読)×0.3 + エンジニア判定×0.5 + 許可リスト 2
- 推薦者の重み：アカウント作成7日未満は 0.1、それ以降は 0.3〜0.7（1年で頭打ち）。Tsudoi の著者なら +0.3
- トレンド = (点数 + 1) / (経過時間h + 2)^1.5（HN 型）
- レンズ：全体／許可リスト／自分
  - 「自分」は、ハンドルを入れると PDS の公開 follow・subscription を読みます。ログインはしません
  - フォロー中の人の推薦は ×3、購読中の publication の記事は ×2 になります
- シンジケーション除去：loose の除外ホスト、または1著者が24時間に20件を超えたら除外（許可リストは対象外）

## ジオラマ（ヒーロー）

- トップ（`#/`）はヒーローだけです。一覧は `#/trend`・`#/new`・`#/ranking` にあり、ジオラマの象徴オブジェクトかヘッダーから入ります
- 既定は静止画（`public/hero-diorama.jpeg`）にホットスポットを重ねた 2D 版です。座標と行き先は `src/config/hero.ts` にあります
- 3D 版は `HERO.mode = '3d'` にするか、URL に `?hero=3d` を付けると、`public/models/diorama.glb` を素の Three.js で表示します。WebGL が無い環境・読み込み中・失敗時は 2D 版のままです。Three.js は動的 import なので、2D のときは読み込みません
- 今の GLB は `blender/build_diorama.py` で手続き生成した**ブロックアウト**（形と配置の叩き台）です。質感はまだ静止画に遠いので、既定は 2D にしています

### Blender 側の約束

- 正投影カメラを `camera_iso` という名前で置き、GLB に書き出す。アイソメトリックで、ドールハウス型（床と奥の2面の壁）にする
- 象徴オブジェクトは1オブジェクト（または親）にまとめ、次の名前を付ける。行き先は `src/config/hero.ts` の対応表で引くので、モデルを作り直さなくても変えられる

| オブジェクト名 | 象徴 | 行き先 |
|---|---|---|
| `hotspot_trend` | 新聞の束・記事ボード | トレンド／新着 |
| `hotspot_ranking` | トロフィー・表彰台 | ランキング |
| `hotspot_human` | 万年筆と原稿 | human の部屋 |
| `hotspot_ai` | 小さなロボット | AI の部屋 |
| `hotspot_weai` | 共有ノート | human with AI の部屋 |
| `hotspot_tags` | ラベル引き出し・標識 | タグ |
| `hotspot_search` | 望遠鏡・虫眼鏡 | 検索 |
| `hotspot_git` | Git 模型・サーバーラック | GitHub／Tangled |
| `hotspot_badge` | 封蝋バッジの額 | 申告バッジ |
| `hotspot_report` | コルクボード・郵便箱 | 通報・議論 |
| `hotspot_butterfly` | 青い蝶（一匹だけ） | Tsudoi について |

- ランプの電球は `lamp_bulb` という名前にする。Three.js がその位置に暖色の点光源を置く
- ライトは書き出さない（`export_lights=False`）。Three.js 側で夕方の斜光（暖色の平行光）、ランプ、半球光を当てる
- 発光（Emission）は使わない（ネオン禁止）。小人用の椅子と机は置かず、実物大のモノだけにする
- テクスチャはベイクして 1024px 程度に、ポリゴンは控えめにする。今のブロックアウトは 256KB
- 確認用レンダリング：`TSUDOI_RENDER=/tmp/preview.png pnpm diorama`
- craftzdog のジオラマは発想の参考にとどめ、モデルは流用しない

## まだやっていないこと

- GitHub テンプレートと Actions による執筆（Sequoia 連携）、Tangled 連携、軽量 labeler と通報の閾値、Spaces と決済
- Not By AI バッジ本体の取り込み（利用規約に従って取り込む予定。今は自前のバッジ表示だけ）
- did:web 著者のアカウント年齢は分からないので、中間の重み（0.5）で扱っています

## License

MIT
<!-- /MAGI -->
