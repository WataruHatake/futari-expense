import type { ExpenseCategory, PaletteId, PayerId, PlanWhoId, SplitMode } from './types'

// Keep related categories distinguishable while respecting the selected palette.
const shade = (base: string, accent: string) =>
  'color-mix(in srgb, var(--cat-' + base + ') 65%, var(--cat-' + accent + '))'

export const CATEGORIES: readonly ExpenseCategory[] = [
  { id: 'dining', name: '外食費', color: shade('gift', 'cafe'), aliases: { food: '食事' } },
  { id: 'cafe', name: 'カフェ', color: 'var(--cat-cafe)' },
  { id: 'transport', name: '交通', color: 'var(--cat-transport)' },
  { id: 'play', name: '遊び', color: 'var(--cat-play)' },
  { id: 'shopping', name: '買い物', color: 'var(--cat-shopping)' },
  { id: 'travel', name: '旅行', color: 'var(--cat-travel)' },
  { id: 'gift', name: 'プレゼント', color: 'var(--cat-gift)' },
  { id: 'other', name: 'その他', color: 'var(--cat-other)' },
  { id: 'groceries', name: '食費', color: shade('food', 'travel') },
  { id: 'starbucks', name: 'スタバ', color: shade('food', 'cafe') },
  { id: 'daily', name: '日用品', color: shade('travel', 'transport') },
  { id: 'clothing', name: '衣服', color: shade('shopping', 'gift') },
  { id: 'car', name: '車', color: shade('other', 'food') },
  { id: 'game', name: 'ゲーム', color: shade('transport', 'play') },
  { id: 'hotel', name: 'ホテル', color: shade('play', 'cafe') },
  { id: 'study', name: '勉強', color: shade('transport', 'other') },
  { id: 'gym', name: '筋トレ', color: shade('shopping', 'play'), aliases: { gym: 'ジム', protein: 'プロテイン' } },
  { id: 'rent', name: '家賃', color: shade('transport', 'travel') },
  { id: 'utilities', name: '水道光熱', color: shade('cafe', 'food') },
  { id: 'phone', name: '通信費', color: shade('transport', 'food') },
  { id: 'medical', name: '医療費', color: shade('gift', 'shopping') },
  { id: 'beauty', name: '美容', color: shade('shopping', 'other') },
  { id: 'subscription', name: 'サブスク', color: shade('play', 'other') },
  { id: 'aiSubscription', name: 'AIサブスク', color: shade('play', 'transport') },
  { id: 'pet', name: 'ペット', color: shade('cafe', 'gift') },
  { id: 'hobby', name: '趣味', color: shade('play', 'shopping') },
  { id: 'salary', name: '給与', color: 'var(--cat-food)', kind: 'income' },
  { id: 'bonus', name: '賞与', color: 'var(--cat-cafe)', kind: 'income' },
  { id: 'sidejob', name: '副収入', color: 'var(--cat-transport)', kind: 'income' },
  { id: 'refund', name: '返金', color: 'var(--cat-travel)', kind: 'income' },
  { id: 'incomeOther', name: '臨時収入', color: 'var(--cat-play)', kind: 'income' },
  { id: 'allowance', name: 'お小遣い', color: 'var(--cat-shopping)', kind: 'income' },
  { id: 'resale', name: 'フリマ', color: 'var(--cat-gift)', kind: 'income' },
  { id: 'investment', name: '投資収益', color: shade('food', 'transport'), kind: 'income' },
  { id: 'dividend', name: '配当金', color: shade('cafe', 'food'), kind: 'income' },
  { id: 'interest', name: '利息', color: shade('travel', 'transport'), kind: 'income' },
  { id: 'points', name: 'ポイント', color: shade('gift', 'shopping'), kind: 'income' },
  { id: 'reimbursement', name: '立替精算', color: 'var(--cat-other)', kind: 'income' },
  { id: 'benefit', name: '手当', color: shade('food', 'travel'), kind: 'income' },
  { id: 'remittance', name: '仕送り', color: shade('transport', 'play'), kind: 'income' },
  { id: 'celebration', name: 'お祝い', color: shade('shopping', 'play'), kind: 'income' },
  { id: 'newYear', name: 'お年玉', color: shade('gift', 'cafe'), kind: 'income' },
  { id: 'sales', name: '売上', color: shade('cafe', 'shopping'), kind: 'income' },
  { id: 'adRevenue', name: '広告収入', color: shade('play', 'shopping'), kind: 'income' },
  { id: 'videoRevenue', name: '動画収益', color: shade('shopping', 'gift'), kind: 'income' },
  { id: 'rentalIncome', name: '家賃収入', color: shade('other', 'transport'), kind: 'income' },
]

// The old fork and knife drawing is still available to custom categories.
export const CATEGORY_ICONS: readonly ExpenseCategory[] = [
  ...CATEGORIES, { id: 'food', name: 'フォークとナイフ', color: 'var(--cat-food)' },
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
  return categories.find(c => c.id === id || (c.aliases && Object.hasOwn(c.aliases, id)))
    ?? CATEGORIES.find(c => c.id === 'other')!
}

export function payerName(id: string): string {
  return PAYERS.find((p) => p.id === id)?.name ?? ''
}

export function whoById(id: string) {
  return PLAN_WHO.find((w) => w.id === id) ?? PLAN_WHO[0]
}
