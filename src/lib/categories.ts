import { CATEGORIES } from './constants'
import type { CategoryRecord, ExpenseCategory, SettingsDoc } from './types'

export type SaveCategory = (id: string, change: Partial<CategoryRecord>) => Promise<void>

export function isEmoji(value: string) {
  if (!value || value.length > 40 || !/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(value)) return false
  const segments = new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(value)
  return Array.from(segments).length === 1
}

// Merge by stable ID. An archived category still describes all of its original expenses.
export function readCategories(records: SettingsDoc['expenseCategories']): ExpenseCategory[] {
  const categories = new Map<string, ExpenseCategory>(CATEGORIES.map(c => [c.id, c]))
  for (const [id, record] of Object.entries(records ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (!record || typeof record !== 'object') continue
    const base = categories.get(id)
    const name = base?.name ?? (typeof record.name === 'string' ? record.name.trim() : '')
    if (!name || (!base && !/^custom_[a-z0-9]+$/.test(id))) continue
    // Mix existing palette colors so custom categories remain distinct from the defaults.
    const hash = Array.from(id).reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0)
    const first = hash % CATEGORIES.length
    const second = (first + 1 + (hash >>> 8) % (CATEGORIES.length - 1)) % CATEGORIES.length
    categories.set(id, {
      id, name,
      emoji: typeof record.emoji === 'string' && isEmoji(record.emoji) ? record.emoji : '',
      archived: record.archived === true,
      color: base?.color ?? `color-mix(in srgb, ${CATEGORIES[first].color} 65%, ${CATEGORIES[second].color})`,
    })
  }
  return [...categories.values()]
}
