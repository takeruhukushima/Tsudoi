// MAGI
// AI 申告の正規化。
// ルール：labels（selfLabels）と tags の両方を読む。labels に申告があれば labels 優先。
// 同じ場所に複数の申告があれば「申告矛盾」とし、都合のいい方を選ばない。
import { AUTHORSHIP_VALUES } from '../../config/site';
import type { Authorship, Declaration } from '../types';

const toKind: Record<(typeof AUTHORSHIP_VALUES)[number], Authorship> = {
  'authorship-human': 'human',
  'authorship-ai-assisted': 'ai-assisted',
  'authorship-weai': 'weai',
  'authorship-ai-generated': 'ai-generated',
};
const valueSet = new Set<string>(AUTHORSHIP_VALUES);

function pick(values: string[]): string[] {
  return [...new Set(values.map((v) => v.trim().toLowerCase()).filter((v) => valueSet.has(v)))];
}

export function normalizeDeclaration(labelVals: string[] = [], tags: string[] = []): Declaration {
  const fromLabels = pick(labelVals);
  const fromTags = pick(tags);
  if (fromLabels.length > 1) return { kind: 'conflict', source: 'labels', tagsDisagree: false, values: fromLabels };
  if (fromLabels.length === 1) {
    const v = fromLabels[0] as keyof typeof toKind;
    const tagsDisagree = fromTags.some((t) => t !== v);
    return { kind: toKind[v], source: 'labels', tagsDisagree, values: fromLabels };
  }
  if (fromTags.length > 1) return { kind: 'conflict', source: 'tags', tagsDisagree: false, values: fromTags };
  if (fromTags.length === 1) return { kind: toKind[fromTags[0] as keyof typeof toKind], source: 'tags', tagsDisagree: false, values: fromTags };
  return { kind: 'undeclared', source: 'none', tagsDisagree: false, values: [] };
}

/** 部屋フィルター。混在（all）は申告矛盾・未申告・ai-assisted を含む全件 */
export type Room = 'all' | 'human' | 'ai' | 'weai';
export const ROOMS: { id: Room; label: string; hint: string }[] = [
  { id: 'all', label: '混在', hint: 'すべての記事（未申告・申告矛盾・AI支援を含む）' },
  { id: 'human', label: 'human only', hint: 'authorship-human の申告のみ' },
  { id: 'ai', label: 'AI only', hint: 'authorship-ai-generated の申告のみ' },
  { id: 'weai', label: 'WEAI', hint: '人とAIの共作（authorship-weai）の申告のみ' },
];

export function inRoom(kind: Authorship, room: Room): boolean {
  switch (room) {
    case 'all':
      return true;
    case 'human':
      return kind === 'human';
    case 'ai':
      return kind === 'ai-generated';
    case 'weai':
      return kind === 'weai';
  }
}

export const BADGE: Record<Authorship, { label: string; title: string }> = {
  human: { label: 'Human', title: '人間が書いたと申告（authorship-human）' },
  'ai-assisted': { label: 'AI-assisted', title: 'AIの支援を受けて人間が書いたと申告（authorship-ai-assisted）' },
  weai: { label: 'WEAI', title: '人とAIの共作と申告（authorship-weai）' },
  'ai-generated': { label: 'AI-generated', title: 'AIが生成したと申告（authorship-ai-generated）。悪いことではありません' },
  undeclared: { label: '未申告', title: '申告がありません' },
  conflict: { label: '申告矛盾', title: '複数の申告が同時にあります。どれかを選ばずに矛盾として表示しています' },
};
// /MAGI
