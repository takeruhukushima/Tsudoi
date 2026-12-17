// MAGI
// ヒーロー（ジオラマ）の設定。モデルや画像を作り直さなくても、行き先・ラベル・座標はここで変えられる。
import { href } from '../lib/router.svelte';

export interface Hotspot {
  /** glTF のオブジェクト名（hotspot_xxx）と一致させる */
  id: string;
  label: string;
  /** 象徴オブジェクトの説明（ツールチップ・aria） */
  object: string;
  href: string;
  /** 2D 版の座標（画像に対する %） */
  x: number;
  y: number;
}

export const HERO = {
  /**
   * '2d'   : 静止画＋ホットスポット
   * '3d'   : GLB があれば Three.js、無ければ 2D
   * URL に ?hero=3d / ?hero=2d を付けると一時的に切り替えられる
   */
  mode: '2d' as '2d' | '3d',
  image: './hero-diorama.jpeg',
  imageAlt: '夕方の光とランプに照らされた、木の机と本棚のある秘密基地のような部屋のジオラマ',
  /** 画像の縦横比（width / height） */
  aspect: 2496 / 1649,
  glb: './models/diorama.glb',
  /** Blender 側の正投影カメラを使わない場合の Three.js カメラ */
  camera: { position: [9, 8, 9] as [number, number, number], target: [0, 1, 0] as [number, number, number], zoom: 1 },
};

// 座標は public/hero-diorama.jpeg（2496×1649）に合わせた値
export const HOTSPOTS: Hotspot[] = [
  { id: 'hotspot_trend', label: 'トレンド／新着', object: '新聞の束', href: href.trend(), x: 28.2, y: 62 },
  { id: 'hotspot_ranking', label: 'ランキング', object: 'トロフィー', href: href.ranking(), x: 56.2, y: 30 },
  { id: 'hotspot_human', label: 'human の部屋', object: '万年筆と原稿', href: href.room('human'), x: 53.5, y: 51.5 },
  { id: 'hotspot_ai', label: 'AI の部屋', object: '小さなロボット', href: href.room('ai'), x: 61.2, y: 44.5 },
  { id: 'hotspot_weai', label: 'human with AI の部屋', object: '共有ノート（棚の本）', href: href.room('human-with-ai'), x: 72, y: 68 },
  { id: 'hotspot_tags', label: 'タグ', object: 'ラベルの付いた引き出し', href: href.tags(), x: 18.5, y: 74 },
  { id: 'hotspot_search', label: '検索', object: '望遠鏡と虫眼鏡', href: href.search(), x: 67.5, y: 39 },
  { id: 'hotspot_git', label: 'GitHub／Tangled', object: 'サーバーラック', href: href.git(), x: 84.3, y: 51.5 },
  { id: 'hotspot_badge', label: '申告バッジ', object: '封蝋バッジの額', href: href.badges(), x: 65.3, y: 18 },
  { id: 'hotspot_report', label: '通報・議論', object: '郵便箱とコルクボード', href: href.community(), x: 76.5, y: 44 },
  { id: 'hotspot_butterfly', label: 'Tsudoi について', object: '青い蝶', href: href.about(), x: 30.7, y: 15.5 },
];
// /MAGI
