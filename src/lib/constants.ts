import type { CategoryId, ExpenseCategory, PaletteId, PayerId, PlanWhoId, SplitMode } from './types'

export const CATEGORIES: readonly { id: CategoryId; name: string; color: string }[] = [
  { id: 'food', name: '食事', color: 'var(--cat-food)' },
  { id: 'cafe', name: 'カフェ', color: 'var(--cat-cafe)' },
  { id: 'transport', name: '交通', color: 'var(--cat-transport)' },
  { id: 'play', name: '遊び', color: 'var(--cat-play)' },
  { id: 'shopping', name: '買い物', color: 'var(--cat-shopping)' },
  { id: 'travel', name: '旅行', color: 'var(--cat-travel)' },
  { id: 'gift', name: 'プレゼント', color: 'var(--cat-gift)' },
  { id: 'other', name: 'その他', color: 'var(--cat-other)' },
]

export const PAYERS: readonly { id: PayerId; name: string }[] = [
  { id: 'wataru', name: 'わたる' },
  { id: 'yuna', name: 'ゆな' },
  { id: 'split', name: '割り勘' },
]

export const PLAN_WHO: readonly { id: PlanWhoId; name: string; color: string }[] = [
  { id: 'both', name: 'ふたり', color: 'var(--person-both)' },
  { id: 'wataru', name: 'わたる', color: 'var(--person-wataru)' },
  { id: 'yuna', name: 'ゆな', color: 'var(--person-yuna)' },
]

export const SPLIT_MODES: readonly { id: SplitMode; name: string }[] = [
  { id: 'equal', name: '均等' },
  { id: 'percent', name: '％で指定' },
  { id: 'amount', name: '金額で指定' },
]

export const PALETTES: Record<PaletteId, string> = {
  original: 'Jade Breeze',
  monochrome: 'Silver Ink',
  'cocoa-dusk': 'Cocoa Dusk',
  'blue-horizon': 'Blue Horizon',
  'blush-harmony': 'Blush Harmony',
  'violet-dream': 'Violet Dream',
  'cotton-bloom': 'Cotton Bloom',
  'earthy-moss': 'Earthy Moss',
  'crystal-mist': 'Crystal Mist',
  'candy-pop': 'Candy Pop',
  'midnight-linen': 'Midnight Linen',
  'rosy-overcast': 'Rosy Overcast',
}

export const PALETTE_IDS = Object.keys(PALETTES) as PaletteId[]

export const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const

export function catById(id: string, categories: readonly ExpenseCategory[] = CATEGORIES): ExpenseCategory {
  return categories.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1]
}

export function payerName(id: string): string {
  return PAYERS.find((p) => p.id === id)?.name ?? ''
}

export function whoById(id: string) {
  return PLAN_WHO.find((w) => w.id === id) ?? PLAN_WHO[0]
}
