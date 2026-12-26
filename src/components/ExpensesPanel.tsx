import { catById, payerName, PAYERS } from '@/lib/constants'
import { filterExpenses, filtersForMonth, type ExpenseFilters } from '@/lib/expense-search'
import { dateLabel, monthKeyOf, monthLabel, yen } from '@/lib/format'
import { cashflow, entriesByDate, signedYen, type LedgerItem } from '@/lib/ledger'
import { isExpense, splitLabel } from '@/lib/money'
import type { Expense, ExpenseCategory, PayerId } from '@/lib/types'

import { CategoryIcon, IconCalendar, IconChevronRight, IconReceipt, IconSearch } from './Icons'
import { LedgerCalendar } from './LedgerCalendar'
import { CashflowSummary } from './LedgerScope'

interface ExpensesPanelProps {
  viewMonth: string
  expenses: readonly LedgerItem[]
  categories: readonly ExpenseCategory[]
  personal: boolean
  calendar: boolean
  day: string
  today: string
  filters: ExpenseFilters | null
  onChangeFilters: (filters: ExpenseFilters | null) => void
  onSelectDay: (day: string) => void
  onChangeCalendar: (value: boolean) => void
  onSelectExpense: (expense: Expense) => void
}

function EntryRow({ entry, categories, personal, onSelectExpense }: {
  entry: LedgerItem
} & Pick<ExpensesPanelProps, 'categories' | 'personal' | 'onSelectExpense'>) {
  const c = catById(entry.category, categories)
  const title = entry.title.trim() || c.name
  const memo = entry.memo.trim()
  const reflected = personal && entry.sharedTotal != null
  const income = !isExpense(entry)
  const sub = [title === c.name ? '' : c.name,
    reflected ? 'ふたりから反映' : personal ? '' : payerName(entry.payer),
    entry.excludeFromRatio && !income ? 'おごり' : ''].filter(Boolean).join('・')
  const className = 'row' + (entry.amount >= 1_000_000 ? ' long-amount' : '')
  const contents = (
    <>
      <span className="category-icon" style={{ color: c.color }}>
        <CategoryIcon id={c.id} icon={c.icon} />
      </span>
      <span className="row-main">
        <span className="row-title">{title}</span>
        {sub && <span className="row-sub">{sub}</span>}
        {entry.payer === 'split' && (
          <span className="row-sub">{reflected ? '全体 ' + yen(entry.sharedTotal!) + ' のうち自分の分' : splitLabel(entry)}</span>
        )}
        {memo && memo !== title && <span className="row-sub expense-memo">{memo}</span>}
      </span>
      <span className={'row-amount' + (income ? ' positive' : '')}>
        <span className="sr-only">{income ? '収入' : '支出'}</span>
        {income ? signedYen(entry.amount) : yen(entry.amount)}
      </span>
    </>
  )
  return reflected ? (
    <div className={className + ' reflected-entry'} data-expense={entry.id}>{contents}</div>
  ) : (
    <button type="button" className={className} data-expense={entry.id} onClick={() => onSelectExpense(entry)}>
      {contents}<IconChevronRight />
    </button>
  )
}

function LedgerSearch({ expenses, viewMonth, categories, personal, filters, onChangeFilters }: ExpensesPanelProps & { filters: ExpenseFilters }) {
  const months = Array.from(new Set([viewMonth, filters.month, ...expenses.map(e => monthKeyOf(e.date))])).filter(Boolean).sort().reverse()
  const used = new Set([filters.category, ...expenses.map(e => catById(e.category, categories).id)])
  const patch = (change: Partial<ExpenseFilters>) => onChangeFilters({ ...filters, ...change })
  return (
    <div className="ledger-search" role="search">
      <div className="history-heading">
        <h1 className="app-h2">{personal ? '個人' : 'ふたり'}の収支を検索</h1>
        <button type="button" className="text-action" onClick={() => onChangeFilters(null)}>閉じる</button>
      </div>
      <label className="search-field">
        <IconSearch />
        <input type="search" autoComplete="off" autoFocus={!filters.category} aria-label="収支を検索"
          placeholder="タイトル・メモ・カテゴリ・金額" value={filters.query}
          onChange={event => patch({ query: event.target.value })} />
      </label>
      <div className="search-filters">
        <select aria-label="対象期間" value={filters.month} onChange={e => patch({ month: e.target.value })}>
          <option value="">全期間</option>
          {months.map(key => <option key={key} value={key}>{monthLabel(key)}</option>)}
        </select>
        <select aria-label="カテゴリで絞り込み" value={filters.category} onChange={e => patch({ category: e.target.value })}>
          <option value="">全カテゴリ</option>
          {categories.filter(c => used.has(c.id)).map(c => (
            <option key={c.id} value={c.id}>{c.name}{c.id.startsWith('shared:') && '（ふたり）'}</option>
          ))}
        </select>
        {!personal && <select aria-label="人で絞り込み" value={filters.payer} onChange={e => patch({ payer: e.target.value as PayerId | '' })}>
          <option value="">全員</option>
          {PAYERS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>}
      </div>
    </div>
  )
}

export function ExpensesPanel(props: ExpensesPanelProps) {
  const { viewMonth, expenses, categories, personal, calendar, day, today, filters, onChangeFilters, onChangeCalendar, onSelectDay, onSelectExpense } = props
  const month = expenses.filter(e => monthKeyOf(e.date) === viewMonth)
  const list = filters ? filterExpenses(expenses, categories, filters) : calendar ? month.filter(e => e.date === day) : month
  const groups = entriesByDate(list)
  return (
    <section id="panel-expenses" className="panel">
      {filters ? (
        <>
          <LedgerSearch {...props} filters={filters} />
          <div className="history-heading">
            <h2 id="expense-summary" aria-live="polite">検索結果　{list.length}件</h2>
            <button type="button" className="text-action" onClick={() => onChangeFilters(filtersForMonth(viewMonth))}>条件をクリア</button>
          </div>
          <CashflowSummary entries={list} label="検索結果の収支" />
        </>
      ) : (
        <>
          <div className="history-heading">
            <div className="ledger-view" role="group" aria-label="家計簿の表示">
              <button type="button" aria-pressed={!calendar} onClick={() => onChangeCalendar(false)}><IconReceipt />一覧</button>
              <button type="button" aria-pressed={calendar} onClick={() => onChangeCalendar(true)}><IconCalendar />カレンダー</button>
            </div>
            <button type="button" className="text-action" onClick={() => onChangeFilters(filtersForMonth(viewMonth))}>
              <IconSearch />検索
            </button>
          </div>
          {calendar && <LedgerCalendar month={viewMonth} entries={month} selected={day} today={today} onSelect={onSelectDay} />}
          {!calendar && <h2 className="sr-only" id="expense-summary">収支履歴 {list.length}件</h2>}
        </>
      )}
      <div id="expense-list">
        {[...groups].map(([date, items]) => {
          const { spending, income, balance } = cashflow(items)
          return (
            <div key={date} className="day-section">
              {(!calendar || filters) && (
                <div className="day-head">
                  <span>{filters?.month === '' && date.slice(0, 4) + '年'}{dateLabel(date)}</span>
                  {items.length > 1 && <span className="day-total">{income ? '収支 ' + signedYen(balance) : '計 ' + yen(spending)}</span>}
                </div>
              )}
              <div className="group-card">
                {items.map(entry => <EntryRow key={entry.id} entry={entry} categories={categories} personal={personal} onSelectExpense={onSelectExpense} />)}
              </div>
            </div>
          )
        })}
      </div>
      {!list.length && (
        <div className="empty" id="expense-empty">
          {filters ? <><IconSearch /><p>条件に合う記録がありません。</p></> : (
            <><IconReceipt strokeWidth={1.6} />
              <p>{calendar ? 'この日' : 'この月'}の記録はまだありません。<br />右下の＋から追加できます。</p>
            </>
          )}
        </div>
      )}
    </section>
  )
}
