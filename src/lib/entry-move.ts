import { uid } from './format'
import { normalizeExpenses, personalInput } from './ledger'
import { applyRecurringChange, type RecurringChange, type RecurringRules, type Schedule } from './recurring'
import type {
  Expense, ExpenseWriteInput, LedgerScope, PersonalData, PersonalEntry, PersonalInput, RawAppData, RawExpense,
} from './types'

export interface LedgerMove {
  from: LedgerScope
  previous: Expense
  data: ExpenseWriteInput
  future?: { revision: number; through: string; schedule: Schedule; newRuleId: string }
}

interface Changes {
  sharedRules?: RecurringRules<ExpenseWriteInput>
  personalRules?: RecurringRules<PersonalInput>
  sharedEntry?: ExpenseWriteInput
  personalEntry?: PersonalInput & { ts: number }
}

function checkOriginal({ from, previous }: LedgerMove, current?: RawExpense | PersonalEntry) {
  if (!current) throw { code: 'not-found' }
  // Personal rows have a display-only payer. Legacy shared rows used memo as the title.
  const actual = from === 'shared' ? normalizeExpenses([current as RawExpense])[0] : current
  const fields = ['date', 'amount', 'kind', 'category', 'title', 'memo', 'ts'] as const
  const sharedFields = ['payer', 'excludeFromRatio', 'splitMode', 'splitPctWataru', 'splitAmtWataru', 'splitAmtYuna'] as const
  if (fields.some(key => previous[key] !== actual[key]) ||
    (from === 'shared' && sharedFields.some(key => previous[key] !== (actual as Expense)[key]))) {
    throw new Error('この記録は変更されました。一覧から開き直してください。')
  }
}

// Derive both writes from the same snapshot. Never copy an entire rule, its history or a projected row.
export function planMove(
  move: LedgerMove, original: RawExpense | PersonalEntry | undefined,
  sharedRules?: RecurringRules<ExpenseWriteInput>, personalRules?: RecurringRules<PersonalInput>,
): Changes {
  const { previous, data, future, from } = move
  const changes: Changes = {}
  const removal: RecurringChange<never> | null = future
    ? { type: 'future', id: previous.id, revision: future.revision, through: future.through, replacement: null }
    : previous.occurrence ? { type: 'once', occurrence: previous.occurrence, entry: null } : null
  if (!removal) checkOriginal(move, original)
  else if (from === 'shared') changes.sharedRules = applyRecurringChange(sharedRules, removal)
  else changes.personalRules = applyRecurringChange(personalRules, removal)

  if (future) {
    if (data.date <= future.through) throw new Error('次回は明日以降の日付にしてください。')
    const start = <T extends ExpenseWriteInput | PersonalInput>(entry: T): RecurringChange<T> => ({
      type: 'start', id: future.newRuleId, rule: { ...future.schedule, entry, ts: Date.now(), revision: 1 },
    })
    if (from === 'shared') changes.personalRules = applyRecurringChange(personalRules, start(personalInput(data)))
    else changes.sharedRules = applyRecurringChange(sharedRules, start(data))
  } else {
    const ts = previous.ts ?? Date.now()
    if (from === 'shared') changes.personalEntry = { ...personalInput(data), ts }
    else changes.sharedEntry = { ...data, ts }
  }
  return changes
}

export function moveInMemory(move: LedgerMove, shared: RawAppData, personal: PersonalData) {
  const { from, previous } = move
  const source = from === 'shared' ? shared.expenses : personal.entries
  const index = source.findIndex(e => e.id === previous.id)
  const changes = planMove(move, source[index], shared.settings.recurring, personal.profile.recurring)
  if (!previous.occurrence && !move.future) source.splice(index, 1)
  if (changes.sharedRules) shared.settings.recurring = changes.sharedRules
  if (changes.personalRules) personal.profile.recurring = changes.personalRules
  if (changes.sharedEntry) shared.expenses.push({ ...changes.sharedEntry, id: uid() })
  if (changes.personalEntry) personal.entries.push({ ...changes.personalEntry, id: uid() })
}
