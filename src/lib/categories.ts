import { CATEGORIES, CATEGORY_ICONS } from './constants'
import type { CategoryRecord, EntryKind, ExpenseCategory, SettingsDoc } from './types'

export type SaveCategory = (id: string, change: Partial<CategoryRecord>) => Promise<void>

const legacyIcons: Record<string, string> = {
  '🏠': 'rent', '🛒': 'groceries', '🍽️': 'dining', '☕': 'cafe', '🍺': 'dining', '🍰': 'cafe',
  '🚗': 'car', '🚃': 'transport', '✈️': 'travel', '⛽': 'car', '💡': 'utilities', '📱': 'phone',
  '🧻': 'daily', '👕': 'clothing', '💄': 'beauty', '💊': 'medical', '🏥': 'medical', '🐾': 'pet',
  '🎁': 'gift', '🎬': 'play', '🎮': 'game', '📚': 'study', '🏋️': 'gym', '💰': 'salary',
}

// Keep existing custom colors stable when presets are reordered or combined.
const customColors = ['food', 'cafe', 'transport', 'play', 'shopping', 'travel', 'gift', 'other']

export const categoryNameKey = (name: string) => name.trim().normalize('NFKC').toLowerCase()

// Custom IDs can also be UUIDs in older iPhone backups and Web imports.
export function isCustomCategory(id: string) {
  return /^(custom_[a-z0-9]+|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.test(id)
}

const mergedExpenses = new Map(CATEGORIES.flatMap(c => c.aliases
  ? [c.name, ...Object.values(c.aliases)].map(name => [categoryNameKey(name), c] as const)
  : []))

export function mergedExpense(name: string) {
  return mergedExpenses.get(categoryNameKey(name))
}

function resolveIcon(record: Partial<CategoryRecord>, name: string, base?: ExpenseCategory) {
  if (record.icon && CATEGORY_ICONS.some(c => c.id === record.icon)) return record.icon
  return base?.id ?? CATEGORIES.find(c => categoryNameKey(c.name) === categoryNameKey(name))?.id ??
    (record.emoji && Object.hasOwn(legacyIcons, record.emoji) ? legacyIcons[record.emoji] : 'other')
}

// Merge by stable ID. An archived category still describes all of its original expenses.
export function readCategories(records?: SettingsDoc['expenseCategories']): ExpenseCategory[] {
  const categories = new Map<string, ExpenseCategory>(CATEGORIES.map(c => [c.id, c]))
  const overrides = { ...records }
  // An old icon can carry over, but hiding just one old category should not hide its replacement.
  for (const [old, target] of [['food', 'dining'], ['protein', 'gym']]) {
    const previous = overrides[old]
    if (!overrides[target] && previous && !previous.archived) overrides[target] = previous
  }
  for (const [id, record] of Object.entries(overrides).sort(([a], [b]) => a.localeCompare(b))) {
    if (!record || typeof record !== 'object') continue
    const base = categories.get(id)
    const name = base?.name ?? (typeof record.name === 'string' ? record.name.trim() : '')
    if (!name || (!base && !isCustomCategory(id))) continue
    const merged = !base && record.kind !== 'income' && mergedExpense(name)
    if (merged) {
      const target = categories.get(merged.id)!
      categories.set(target.id, { ...target, aliases: { ...target.aliases, [id]: name } })
      continue
    }
    // Mix existing palette colors so custom categories remain distinct from the defaults.
    const hash = Array.from(id).reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 0)
    const first = hash % customColors.length
    const second = (first + 1 + (hash >>> 8) % (customColors.length - 1)) % customColors.length
    categories.set(id, {
      ...base,
      id, name,
      icon: resolveIcon(record, name, base),
      kind: base ? base.kind : record.kind === 'income' ? 'income' : 'expense',
      emoji: typeof record.emoji === 'string' ? record.emoji : undefined,
      archived: record.archived === true,
      color: base?.color ?? `color-mix(in srgb, var(--cat-${customColors[first]}) 65%, var(--cat-${customColors[second]}))`,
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
      : ['dining', 'cafe', 'transport', 'play', 'shopping', 'travel', 'hotel', 'starbucks']
  // The last slot can be replaced by the entry's current category when editing.
  if (recurring && kind === 'expense') priority.splice(4, 0, 'subscription', 'aiSubscription')
  const options = categories.filter(c => (c.kind ?? 'expense') === kind &&
    (!c.archived || c.id === existingId || (existingId && c.aliases && Object.hasOwn(c.aliases, existingId))))
  const ordered = [
    ...priority.flatMap(id => options.filter(c => c.id === id)),
    ...options.filter(c => isCustomCategory(c.id)),
    ...options.filter(c => !priority.includes(c.id) && !isCustomCategory(c.id)),
  ]
  const byName = new Map<string, ExpenseCategory>()
  for (const category of ordered) {
    const key = categoryNameKey(category.name)
    const previous = byName.get(key)
    if (!previous || category.id === existingId || (previous.id !== existingId && isCustomCategory(category.id))) {
      byName.set(key, category)
    }
  }
  // Keep the stored ID when only the amount, memo or schedule changes.
  return [...byName.values()].map(c =>
    existingId && existingId !== c.id && c.aliases && Object.hasOwn(c.aliases, existingId)
      ? { ...c, id: existingId, icon: c.icon ?? c.id }
      : c)
}
