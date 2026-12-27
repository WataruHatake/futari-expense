import { CATEGORIES } from './constants'
import type { CategoryRecord, EntryKind, ExpenseCategory, SettingsDoc } from './types'

export type SaveCategory = (id: string, change: Partial<CategoryRecord>) => Promise<void>

const legacyIcons: Record<string, string> = {
  '🏠': 'rent', '🛒': 'groceries', '🍽️': 'dining', '☕': 'cafe', '🍺': 'dining', '🍰': 'cafe',
  '🚗': 'car', '🚃': 'transport', '✈️': 'travel', '⛽': 'car', '💡': 'utilities', '📱': 'phone',
  '🧻': 'daily', '👕': 'clothing', '💄': 'beauty', '💊': 'medical', '🏥': 'medical', '🐾': 'pet',
  '🎁': 'gift', '🎬': 'play', '🎮': 'game', '📚': 'study', '🏋️': 'gym', '💰': 'salary',
}

export const categoryNameKey = (name: string) => name.trim().normalize('NFKC').toLowerCase()

function resolveIcon(record: Partial<CategoryRecord>, name: string, base?: ExpenseCategory) {
  if (record.icon && CATEGORIES.some(c => c.id === record.icon)) return record.icon
  return base?.id ?? CATEGORIES.find(c => categoryNameKey(c.name) === categoryNameKey(name))?.id ??
    (record.emoji && Object.hasOwn(legacyIcons, record.emoji) ? legacyIcons[record.emoji] : 'other')
}

// Merge by stable ID. An archived category still describes all of its original expenses.
export function readCategories(records?: SettingsDoc['expenseCategories']): ExpenseCategory[] {
  const categories = new Map<string, ExpenseCategory>(CATEGORIES.map(c => [c.id, c]))
  for (const [id, record] of Object.entries(records ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (!record || typeof record !== 'object') continue
    const base = categories.get(id)
    const name = base?.name ?? (typeof record.name === 'string' ? record.name.trim() : '')
    if (!name || (!base && !/^custom_[a-z0-9]+$/.test(id))) continue
    // Mix existing palette colors so custom categories remain distinct from the defaults.
    const hash = Array.from(id).reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0)
    const first = hash % 8
    const second = (first + 1 + (hash >>> 8) % 7) % 8
    categories.set(id, {
      id, name,
      icon: resolveIcon(record, name, base),
      kind: base ? base.kind : record.kind === 'income' ? 'income' : 'expense',
      emoji: typeof record.emoji === 'string' ? record.emoji : undefined,
      archived: record.archived === true,
      color: base?.color ?? `color-mix(in srgb, ${CATEGORIES[first].color} 65%, ${CATEGORIES[second].color})`,
    })
  }
  return [...categories.values()]
}

// Keep the original ID when an existing custom category now has a built-in namesake.
// Editing older entries must never silently reclassify them.
export function inputCategories(
  categories: readonly ExpenseCategory[], kind: EntryKind, personal: boolean, existingId?: string, recurring = false,
) {
  const priority = kind === 'income'
    ? personal ? ['salary', 'bonus', 'sidejob', 'refund'] : ['refund', 'incomeOther']
    : personal ? ['groceries', 'dining', 'cafe', 'starbucks', 'daily', 'clothing', 'transport', 'car']
      : ['food', 'cafe', 'transport', 'play', 'shopping', 'travel', 'hotel', 'starbucks']
  // The last slot can be replaced by the entry's current category when editing.
  if (recurring && kind === 'expense') priority.splice(4, 0, 'subscription', 'aiSubscription')
  const options = categories.filter(c => (c.kind ?? 'expense') === kind && (!c.archived || c.id === existingId))
  const ordered = [
    ...priority.flatMap(id => options.filter(c => c.id === id)),
    ...options.filter(c => c.id.startsWith('custom_')),
    ...options.filter(c => !priority.includes(c.id) && !c.id.startsWith('custom_')),
  ]
  const byName = new Map<string, ExpenseCategory>()
  for (const category of ordered) {
    const key = categoryNameKey(category.name)
    const previous = byName.get(key)
    if (!previous || category.id === existingId || (previous.id !== existingId && category.id.startsWith('custom_'))) {
      byName.set(key, category)
    }
  }
  return [...byName.values()]
}
