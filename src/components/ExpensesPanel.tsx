import { useLayoutEffect, useRef } from 'react'

import { catById, payerName, PAYERS } from '@/lib/constants'
import { filterExpenses, filtersForMonth, filtersForPeriod, filtersForRecentYear, type ExpenseFilters } from '@/lib/expense-search'
import { amountInYen, dateLabel, monthKeyOf, monthLabel, yen } from '@/lib/format'
import { JP_HOLIDAYS } from '@/lib/holidays-jp'
import { cashflow, entriesByDate, signedYen, type LedgerItem } from '@/lib/ledger'
import { isExpense, splitLabel } from '@/lib/money'
import type { Expense, ExpenseCategory, PayerId } from '@/lib/types'

import { CategoryIcon, IconCalendar, IconChevronRight, IconReceipt, IconRepeat, IconSearch } from './Icons'
import { LedgerCalendar, type CalendarDisplay } from './LedgerCalendar'
import { CalendarFooter } from './MonthCalendar'
import { CashflowSummary } from './LedgerScope'

interface ExpensesPanelProps {
  viewMonth: string
  expenses: readonly LedgerItem[]
  categories: readonly ExpenseCategory[]
  personal: boolean
  calendar: boolean
  display: CalendarDisplay
  fixed: boolean
  onMoveMonth: (step: number) => void
  onToday: () => void
  day: string
  today: string
  filters: ExpenseFilters | null
  fromAnalysis: boolean
  onChangeFilters: (filters: ExpenseFilters | null) => void
  onSelectDay: (day: string) => void
  onChangeCalendar: (value: boolean) => void
  onSelectExpense: (expense: Expense) => void
  onOpenRecurring: () => void
}

function EntryRow({ entry, categories, personal, onSelectExpense, statement }: {
  statement: boolean
  entry: LedgerItem
} & Pick<ExpensesPanelProps, 'categories' | 'personal' | 'onSelectExpense'>) {
  const c = catById(entry.category, categories)
  const title = entry.title.trim() || c.name
  const memo = entry.memo.trim()
  const reflected = personal && entry.sharedTotal != null
  const income = !isExpense(entry)
  const details = [title !== c.name && title, memo && memo !== title && memo].filter(Boolean).join('・')
  const sub = [statement || title === c.name ? '' : c.name,
    reflected ? 'ふたりから反映' : personal ? '' : payerName(entry.payer),
    entry.excludeFromRatio && !income ? 'おごり' : ''].filter(Boolean).join('・')
  const className = 'row' + (entry.amount >= 1_000_000 ? ' long-amount' : '') + (income ? ' income-row' : '')
  const contents = (
    <>
      {!statement && (
        <span className="category-icon" style={{ color: c.color }}>
          <CategoryIcon id={c.id} icon={c.icon} />
        </span>
      )}
      <span className="row-main">
        <span className="row-title">
          {entry.occurrence && <span className="repeat-mark"><IconRepeat /><span className="sr-only">定期収支　</span></span>}
          {statement ? c.name : title}
          {statement && details && <span className="statement-note">（{details}）</span>}
        </span>
        {sub && <span className="row-sub">{sub}</span>}
        {entry.payer === 'split' && (
          <span className="row-sub">{reflected
            ? '全体 ' + (statement ? amountInYen(entry.sharedTotal!) : yen(entry.sharedTotal!)) + ' のうち自分の分'
            : splitLabel(entry)}</span>
        )}
        {!statement && memo && memo !== title && <span className="row-sub expense-memo">{memo}</span>}
      </span>
      <span className={'row-amount' + (income ? ' positive' : '')}>
        <span className="sr-only">{income ? '収入' : '支出'}</span>
        {statement ? amountInYen(entry.amount) : income ? signedYen(entry.amount) : yen(entry.amount)}
      </span>
    </>
  )
  return reflected ? (
    <div className={className + ' reflected-entry'} data-expense={entry.id}>{contents}</div>
  ) : (
    <button type="button" className={className} data-expense={entry.id} onClick={() => onSelectExpense(entry)}>
      {contents}{!statement && <IconChevronRight />}
    </button>
  )
}

function LedgerSearch({ expenses, viewMonth, today, categories, personal, filters, onChangeFilters, fromAnalysis }: ExpensesPanelProps & { filters: ExpenseFilters }) {
  const months = Array.from(new Set([viewMonth, filters.month, ...expenses.map(e => monthKeyOf(e.date))])).filter(Boolean).sort().reverse()
  const years = Array.from(new Set(months.map(month => month.slice(0, 4))))
  const used = new Set([filters.category, ...expenses.map(e => catById(e.category, categories).id)])
  const patch = (change: Partial<ExpenseFilters>) => onChangeFilters({ ...filters, ...change })
  return (
    <div className="ledger-search" role="search">
      <h1 className="sr-only">{personal ? '個人' : 'ふたり'}の収支を検索</h1>
      <div className="search-line">
        <button className="round-action" type="button" aria-label="検索を閉じる" onClick={() => onChangeFilters(null)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
        <label className="search-field">
          <IconSearch />
          <input type="search" autoComplete="off" autoFocus={!fromAnalysis} aria-label="収支を検索"
            placeholder="金額・メモ・カテゴリ" value={filters.query}
            onChange={event => patch({ query: event.target.value })} />
        </label>
      </div>
      <div className="search-filters">
        <select aria-label="対象期間" value={filters.recentThrough ? 'year' : filters.year ?? filters.month}
          onChange={e => {
            const period = e.target.value === 'year' ? filtersForRecentYear(today) : filtersForPeriod(e.target.value)
            patch({ month: period.month, year: period.year, recentThrough: period.recentThrough })
          }}>
          <option value="year">直近1年</option>
          <option value="">全期間</option>
          <optgroup label="年別">{years.map(year => <option key={year} value={year}>{year}年</option>)}</optgroup>
          <optgroup label="月別">{months.map(key => <option key={key} value={key}>{monthLabel(key)}</option>)}</optgroup>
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
  const oneDay = calendar && !!day && !filters
  const list = filters ? filterExpenses(expenses, categories, filters) : oneDay ? month.filter(e => e.date === day) : month
  const groups = entriesByDate(list)
  const statement = calendar || !!filters
  const search = () => onChangeFilters(viewMonth === monthKeyOf(today) ? filtersForRecentYear(today) : filtersForMonth(viewMonth))
  const listRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // Each new period or filter starts with its latest entry, even when the previous list was scrolled.
    if (listRef.current) listRef.current.scrollTop = 0
    if (oneDay && !props.fixed) listRef.current?.querySelector('.selected-summary')?.scrollIntoView({ block: 'nearest' })
  }, [viewMonth, day, oneDay, filters, personal, props.fixed])

  return (
    <section id="panel-expenses" className={statement ? 'panel statement' : 'panel'}>
      {filters ? (
        <div className="search-header">
          <LedgerSearch {...props} filters={filters} />
          <div className="history-heading">
            <h2 id="expense-summary" aria-live="polite">検索結果　{list.length}件</h2>
            {filters.kind && <button className="text-action kind-filter" type="button"
              onClick={() => onChangeFilters({ ...filters, kind: undefined })}>
              {filters.kind === 'income' ? '収入' : '支出'}のみ<span aria-hidden="true">×</span>
              <span className="sr-only">の絞り込みを解除</span>
            </button>}
            <button type="button" className="text-action" onClick={() => onChangeFilters(filtersForMonth(''))}>条件をクリア</button>
          </div>
          <CashflowSummary entries={list} label="検索結果の収支" statement />
        </div>
      ) : calendar ? (
        <LedgerCalendar
          month={viewMonth} entries={month} selected={day} today={today} display={props.display}
          onSelect={onSelectDay} onMoveMonth={props.onMoveMonth}
          onToday={props.onToday} onList={() => onChangeCalendar(false)} onSearch={search}
        />
      ) : (
        <>
          <div className="history-heading ledger-actions">
            <div className="ledger-view" role="group" aria-label="家計簿の表示">
              <button type="button" aria-pressed="true" onClick={() => onChangeCalendar(false)}><IconReceipt />一覧</button>
              <button type="button" aria-pressed="false" onClick={() => onChangeCalendar(true)}><IconCalendar />カレンダー</button>
            </div>
            <button type="button" className="text-action" aria-label="定期収支" onClick={props.onOpenRecurring}>
              <IconRepeat />定期
            </button>
            <button type="button" className="text-action" onClick={search}>
              <IconSearch />検索
            </button>
          </div>
          <h2 className="sr-only" id="expense-summary">収支履歴 {list.length}件</h2>
        </>
      )}
      <div id="expense-list" ref={listRef} role={props.fixed ? 'region' : undefined}
        aria-label={props.fixed ? (personal ? '個人の明細' : 'ふたりの明細') : undefined}
        tabIndex={props.fixed ? 0 : undefined}>
        {oneDay && (
          <div className="selected-summary" aria-live="polite">
            <div className="day-head">
              <h3>{dateLabel(day)} <span className="cal-day-holiday">{JP_HOLIDAYS[day]}</span></h3>
              <button type="button" onClick={() => onSelectDay('')}>月全体に戻る</button>
            </div>
            <CashflowSummary entries={list} label="選択日の収支" statement />
          </div>
        )}
        {[...groups].map(([date, items]) => {
          const { spending, income, balance } = cashflow(items)
          const total = income ? balance : spending
          const fullAmount = statement ? amountInYen(total) : income ? signedYen(total) : yen(total)
          return (
            <div key={date} className="day-section">
              {!oneDay && (
                <div className="day-head">
                  <span>{filters?.month === '' && date.slice(0, 4) !== today.slice(0, 4) && date.slice(0, 4) + '年'}{dateLabel(date)}</span>
                  {items.length > 1 && <span className="day-total">{income ? '収支 ' : '計 '}{fullAmount}</span>}
                </div>
              )}
              <div className="group-card">
                {items.map(entry => <EntryRow key={entry.id} entry={entry} categories={categories} personal={personal}
                  statement={statement} onSelectExpense={onSelectExpense} />)}
              </div>
            </div>
          )
        })}
        {!list.length && (
          <div className="empty" id="expense-empty">
            {filters ? <><IconSearch /><p>条件に合う記録がありません。</p></> : (
              <><IconReceipt strokeWidth={1.6} />
                <p>{oneDay ? 'この日' : 'この月'}の記録はまだありません。<br />右下の＋から追加できます。</p>
              </>
            )}
          </div>
        )}
        {!filters && calendar && !props.fixed && <CalendarFooter viewMonth={viewMonth} onMoveMonth={props.onMoveMonth} />}
      </div>
    </section>
  )
}
