import type { LedgerMove } from './entry-move'
import type { AccountChange, JointAccount } from './joint-account'
import type { Occurrence, RecurringChange, RecurringRules } from './recurring'

export type PersonId = 'wataru' | 'yuna'
export type PayerId = PersonId | 'split'
export type EntryKind = 'expense' | 'income'
export type LedgerScope = 'shared' | 'personal'
export type SplitMode = 'equal' | 'percent' | 'amount'
export type PlanWhoId = 'both' | 'wataru' | 'yuna'
export type PlanFilterId = 'all' | PlanWhoId
export type PlanViewMode = 'list' | 'calendar'
export type AppTab = 'expenses' | 'plans' | 'analysis' | 'settings'
export type LeftoverMode = 'carry' | 'save'
export type ThemeMode = 'auto' | 'light' | 'dark'
export type PaletteId =
  | 'original'
  | 'monochrome'
  | 'cocoa-dusk'
  | 'blue-horizon'
  | 'blush-harmony'
  | 'violet-dream'
  | 'cotton-bloom'
  | 'earthy-moss'
  | 'crystal-mist'
  | 'candy-pop'
  | 'midnight-linen'
  | 'rosy-overcast'

export interface Expense {
  id: string
  occurrence?: Occurrence
  date: string
  category: string
  /** Records written before income support are expenses. */
  kind?: EntryKind
  excludeFromRatio?: boolean
  amount: number
  payer: PayerId | string
  title: string
  memo: string
  splitMode?: SplitMode | null
  splitPctWataru?: number | null
  splitAmtWataru?: number | null
  splitAmtYuna?: number | null
  ts?: number
}

export interface RawExpense extends Omit<Expense, 'title' | 'memo'> {
  title?: string
  memo?: string | null
}

export interface ExpenseWriteInput {
  kind?: EntryKind
  excludeFromRatio?: boolean
  date: string
  category: string
  amount: number
  payer: string
  title: string
  memo: string
  splitMode: SplitMode | null
  splitPctWataru: number | null
  splitAmtWataru: number | null
  splitAmtYuna: number | null
  ts?: number
}

export interface Plan {
  id: string
  date: string
  endDate?: string | null
  plannedBudget?: number | null
  title: string
  who: PlanWhoId | string
  time?: string
  memo?: string
}

export interface PlanWriteInput {
  date: string
  endDate: string | null
  plannedBudget: number | null
  title: string
  who: string
  time: string
  memo: string
}

export interface BudgetRatio {
  wataru: number
  yuna: number
}

export interface BudgetPolicy {
  month: string
  budget: number
  leftoverMode: LeftoverMode
  ratio: BudgetRatio
}

export interface BudgetPolicyInput {
  budget: number
  leftoverMode: LeftoverMode
  ratio: BudgetRatio
}

export interface SettingsPolicyRecord {
  budget?: number | string | null
  leftoverMode?: string | null
  ratio?: Partial<BudgetRatio> | null
}

export interface CategoryRecord {
  name: string
  icon?: string
  kind?: EntryKind
  /** Read-only legacy metadata. Never rendered as a glyph. */
  emoji?: string
  archived?: boolean
}

export interface ExpenseCategory extends CategoryRecord {
  id: string
  color: string
  // Historical IDs and names, scoped to the ledger that owns the category.
  aliases?: Readonly<Record<string, string>>
}

export type PersonalInput = Pick<ExpenseWriteInput, 'date' | 'title' | 'memo' | 'amount' | 'category'> & { kind: EntryKind }
export type PersonalEntry = PersonalInput & { id: string; ts?: number; occurrence?: Occurrence }
/** Personal labels for a matched shared payment. Its amount still comes from the shared ledger. */
export interface SharedLabel {
  member: PersonId
  sourceTitle: string
  sourceCategory: string
  sourceKind: EntryKind
  category: string
  title?: string
}
export interface PersonalProfile {
  member?: PersonId
  expenseCategories?: SettingsDoc['expenseCategories']
  recurring?: RecurringRules<PersonalInput>
  sharedLabels?: Record<string, SharedLabel>
}
export interface PersonalData {
  entries: PersonalEntry[]
  profile: PersonalProfile
}
export interface PersonalBackend {
  start: (onData: (data: PersonalData) => void, onError: (error: unknown) => void) => () => void
  saveMember: (member: PersonId) => Promise<void>
  saveCategory: (id: string, change: Partial<CategoryRecord>) => Promise<void>
  moveEntry: (move: LedgerMove) => Promise<void>
  addEntry: (data: PersonalInput) => Promise<unknown>
  updateEntry: (id: string, data: PersonalInput) => Promise<void>
  deleteEntry: (id: string) => Promise<void>
  changeRecurring: (change: RecurringChange<PersonalInput>) => Promise<void>
}

export interface SettingsDoc extends SettingsPolicyRecord {
  jointAccount?: JointAccount
  recurring?: RecurringRules<ExpenseWriteInput>
  expenseCategories?: Record<string, Partial<CategoryRecord>>
  startMonth?: string | null
  budgetHistory?: Record<string, SettingsPolicyRecord | null | undefined>
}

export interface RawAppData {
  expenses: RawExpense[]
  plans: Plan[]
  settings: SettingsDoc
}

export interface DisplayPreferences {
  theme: ThemeMode
  palette: PaletteId
  startTab: AppTab
  trendMonths: 3 | 6 | 12
  trendDirection: 'horizontal' | 'vertical'
}

export interface AppUser {
  uid: string
  email?: string | null
  displayName?: string | null
}

export interface AppBackend {
  readonly personal: PersonalBackend
  changeJointAccount: (change: AccountChange) => Promise<void>
  changeRecurring: (change: RecurringChange<ExpenseWriteInput>) => Promise<void>
  start: (onData: (data: RawAppData) => void, onError?: (err: unknown, accessLost: boolean) => void) => () => void
  addExpense: (expense: ExpenseWriteInput) => Promise<unknown> | void
  updateExpense: (id: string, expense: ExpenseWriteInput) => Promise<unknown> | void
  deleteExpense: (id: string) => Promise<unknown> | void
  addPlan: (plan: PlanWriteInput) => Promise<unknown> | void
  updatePlan: (id: string, plan: PlanWriteInput) => Promise<unknown> | void
  deletePlan: (id: string) => Promise<unknown> | void
  saveCategory: (id: string, change: Partial<CategoryRecord>) => Promise<unknown> | void
  saveSettings: (month: string, policy: BudgetPolicyInput) => Promise<unknown> | void
}
