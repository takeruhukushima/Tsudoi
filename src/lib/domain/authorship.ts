// MAGI
// 申告の正規化。
// ルール：labels（selfLabels）と tags の両方を読む。labels に申告があれば labels 優先。
// 同じ場所に複数の申告があれば「申告矛盾」とし、都合のいい方を選ばない。
import { declarationKey, isDeclarationKey, type DeclarationKey } from '../../config/site';
import type { Authorship, Declaration } from '../types';

function pick(values: string[]): DeclarationKey[] {
  return [...new Set(values.map(declarationKey).filter(isDeclarationKey))];
}

export function normalizeDeclaration(labelVals: string[] = [], tags: string[] = []): Declaration {
  const fromLabels = pick(labelVals);
  const fromTags = pick(tags);
  if (fromLabels.length > 1) return { kind: 'conflict', source: 'labels', tagsDisagree: false, values: fromLabels };
  if (fromLabels.length === 1) {
    const v = fromLabels[0];
    return { kind: v, source: 'labels', tagsDisagree: fromTags.some((t) => t !== v), values: fromLabels };
  }
  if (fromTags.length > 1) return { kind: 'conflict', source: 'tags', tagsDisagree: false, values: fromTags };
  if (fromTags.length === 1) return { kind: fromTags[0], source: 'tags', tagsDisagree: false, values: fromTags };
  return { kind: 'undeclared', source: 'none', tagsDisagree: false, values: [] };
}

/** 部屋フィルター。混在（all）は未申告・申告矛盾を含む全件 */
export type Room = 'all' | 'human' | 'human-with-ai' | 'ai';
export const ROOMS: { id: Room; label: string; hint: string }[] = [
  { id: 'all', label: '混在', hint: 'すべての記事（未申告・申告矛盾を含む）' },
  { id: 'human', label: 'human only', hint: '「human」の申告のみ' },
  { id: 'human-with-ai', label: 'human with AI', hint: '「human with ai」の申告のみ' },
  { id: 'ai', label: 'AI only', hint: '「ai」の申告のみ' },
];
export const isRoom = (r: string | null | undefined): r is Room => ROOMS.some((x) => x.id === r);

export function inRoom(kind: Authorship, room: Room): boolean {
  return room === 'all' || kind === room;
}

export const BADGE: Record<Authorship, { label: string; title: string }> = {
  human: { label: 'Human', title: '人間が書いたと申告（human）' },
  'human-with-ai': { label: 'Human with AI', title: '人とAIで書いたと申告（human with ai）' },
  ai: { label: 'AI', title: 'AIが書いたと申告（ai）。悪いことではありません' },
  undeclared: { label: '未申告', title: '申告がありません' },
  conflict: { label: '申告矛盾', title: '複数の申告が同時にあります。どれかを選ばずに矛盾として表示しています' },
};
// /MAGI
