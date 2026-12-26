import type { ExpenseCategory, PaletteId, PayerId, PlanWhoId, SplitMode } from './types'

export const CATEGORIES: readonly ExpenseCategory[] = [
  { id: 'food', name: '食事', color: 'var(--cat-food)' },
  { id: 'cafe', name: 'カフェ', color: 'var(--cat-cafe)' },
  { id: 'transport', name: '交通', color: 'var(--cat-transport)' },
  { id: 'play', name: '遊び', color: 'var(--cat-play)' },
  { id: 'shopping', name: '買い物', color: 'var(--cat-shopping)' },
  { id: 'travel', name: '旅行', color: 'var(--cat-travel)' },
  { id: 'gift', name: 'プレゼント', color: 'var(--cat-gift)' },
  { id: 'other', name: 'その他', color: 'var(--cat-other)' },
  { id: 'groceries', name: '食費', color: 'var(--cat-food)' },
  { id: 'dining', name: '外食費', color: 'var(--cat-food)' },
  { id: 'starbucks', name: 'スタバ', color: 'var(--cat-cafe)' },
  { id: 'daily', name: '日用品', color: 'var(--cat-shopping)' },
  { id: 'clothing', name: '衣服', color: 'var(--cat-shopping)' },
  { id: 'car', name: '車', color: 'var(--cat-transport)' },
  { id: 'game', name: 'ゲーム', color: 'var(--cat-play)' },
  { id: 'hotel', name: 'ホテル', color: 'var(--cat-travel)' },
  { id: 'study', name: '勉強', color: 'var(--cat-transport)' },
  { id: 'gym', name: 'ジム', color: 'var(--cat-play)' },
  { id: 'rent', name: '家賃', color: 'var(--cat-travel)' },
  { id: 'utilities', name: '水道光熱', color: 'var(--cat-cafe)' },
  { id: 'phone', name: '通信費', color: 'var(--cat-transport)' },
  { id: 'medical', name: '医療費', color: 'var(--cat-gift)' },
  { id: 'beauty', name: '美容', color: 'var(--cat-shopping)' },
  { id: 'subscription', name: 'サブスク', color: 'var(--cat-play)' },
  { id: 'pet', name: 'ペット', color: 'var(--cat-cafe)' },
  { id: 'hobby', name: '趣味', color: 'var(--cat-play)' },
  { id: 'salary', name: '給与', color: 'var(--cat-food)', kind: 'income' },
  { id: 'bonus', name: '賞与', color: 'var(--cat-cafe)', kind: 'income' },
  { id: 'sidejob', name: '副収入', color: 'var(--cat-transport)', kind: 'income' },
  { id: 'refund', name: '返金', color: 'var(--cat-travel)', kind: 'income' },
  { id: 'incomeOther', name: '臨時収入', color: 'var(--cat-play)', kind: 'income' },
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
  return categories.find((c) => c.id === id) ?? CATEGORIES.find(c => c.id === 'other')!
}

export function payerName(id: string): string {
  return PAYERS.find((p) => p.id === id)?.name ?? ''
}

export function whoById(id: string) {
  return PLAN_WHO.find((w) => w.id === id) ?? PLAN_WHO[0]
}
