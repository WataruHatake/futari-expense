import { useLayoutEffect, useRef, useState } from 'react'

import { categoryTotals, savingsForYear } from '@/lib/analysis'
import { policyForMonth } from '@/lib/budget'
import { whoById } from '@/lib/constants'
import { filterExpenses, filtersForMonth, filtersForPeriod, type ExpenseFilters } from '@/lib/expense-search'
import { monthKeyOf, yen } from '@/lib/format'
import { inputCategories } from '@/lib/categories'
import { isExpense, nextContributionText, totalBurden } from '@/lib/money'
import type { Expense, ExpenseCategory } from '@/lib/types'

import { CashflowSummary } from './LedgerScope'
import { CategoryIcon, IconChevronRight } from './Icons'
import { GlassTabs } from './liquid-glass/glass-tabs'
import { MonthNavigation } from './MonthNavigation'
import { SavingsChart, SavingsList } from './SavingsChart'
import { JointAccountPanel, type JointAccountProps } from './JointAccountPanel'
import { TrendChart, type TrendChartProps } from './TrendChart'

const views = [
  { value: 'expense', label: '支出' },
  { value: 'income', label: '収入' },
  { value: 'savings', label: '貯金額' },
  { value: 'annualExpense', label: '年間支出' },
  { value: 'annualIncome', label: '年間収入' },
] as const

export type AnalysisView = typeof views[number]['value']

interface AnalysisPanelProps extends TrendChartProps {
  joint: JointAccountProps
  view: AnalysisView
  currentMonth: string
  personal: boolean
  categories: readonly ExpenseCategory[]
  onView: (view: AnalysisView) => void
  onMoveMonth: (step: number) => void
  onToday: () => void
  onOpenEntries: (filters: ExpenseFilters) => void
}

function BurdenSummary({ list, total, budgetPolicies, viewMonth }: {
  list: readonly Expense[]
  total: number
} & Pick<TrendChartProps, 'budgetPolicies' | 'viewMonth'>) {
  // Burden per person
  const burden = totalBurden(list)
  const included = burden.wataru + burden.yuna
  const excluded = total - included
  const wataruPercent = included ? Math.round((burden.wataru / included) * 100) : 0
  const ratio = policyForMonth(budgetPolicies, viewMonth).ratio

  return (
    <div className="card" id="burden-card">
      <h2 className="app-h2">ふたりの負担額</h2>
      {excluded > 0 && <p className="sub" id="burden-excluded">
        対象 {yen(included)} ／ おごり {yen(excluded)} を除外
      </p>}
      <div id="burden-area">
        {(['wataru', 'yuna'] as const).map((id) => {
          const person = whoById(id)
          return (
            <div key={id} className="burden-row">
              <div className="burden-head">
                <span>
                  {person.name}
                  {included > 0 && <small>{id === 'wataru' ? wataruPercent : 100 - wataruPercent}%</small>}
                </span>
                <b>{yen(burden[id])}</b>
              </div>
              <div className="bar-track">
                <div className="bar-fill" style={{ background: person.color, width: `${(burden[id] / (included || 1)) * 100}%` }} />
              </div>
            </div>
          )
        })}
        <div className="contribution-guide">
          <b>
            目標　わたる {ratio.wataru}：ゆな {ratio.yuna}
          </b>
          <br />
          {!included && excluded ? 'この月は負担比の対象になる支出がありません。' : nextContributionText(burden, ratio)}
        </div>
      </div>
    </div>
  )
}

type Parts = ReturnType<typeof categoryTotals>

function CategoryChart({ parts, total, label }: { parts: Parts; total: number; label: string }) {
  const radius = 80
  const circumference = 2 * Math.PI * radius
  let offset = 0
  const segments = parts.map(({ cat, value }) => {
    const fraction = value / total
    const start = offset
    offset += fraction
    const mid = 2 * Math.PI * (start + fraction / 2)
    const x = 120 + radius * Math.sin(mid)
    const y = 120 - radius * Math.cos(mid)
    // Label only segments with room. The full names and values are always available below.
    const width = Array.from(cat.name).length
    const showName = width <= 5 && fraction >= Math.max(0.095, width * 0.037)
    const gap = parts.length > 1 ? Math.min(1.5, fraction * circumference / 5) : 0
    return { cat, x, y, showName, start: start * circumference, length: fraction * circumference - gap }
  })
  return (
    <svg className="category-chart" viewBox="0 0 240 240" role="img" aria-label={'カテゴリ別' + label + 'の円グラフ'}>
      {segments.map(({ cat, start, length }) => (
        <circle key={cat.id} cx="120" cy="120" r={radius} fill="none" stroke={cat.color} strokeWidth="74"
          strokeDasharray={length + ' ' + (circumference - length)} strokeDashoffset={-start} transform="rotate(-90 120 120)" />
      ))}
      {segments.map(({ cat, showName, x, y }) => showName && (
        <text x={x} y={y} key={cat.id} textAnchor="middle" dominantBaseline="central">{cat.name}</text>
      ))}
    </svg>
  )
}

function CategoryRow({ cat, value, total, label, onSelect }: {
  cat: ExpenseCategory
  value: number
  total: number
  label: string
  onSelect: () => void
}) {
  return (
    <button type="button" className="legend-row" onClick={onSelect}>
      <span className="legend-icon" style={{ color: cat.color }}><CategoryIcon id={cat.id} icon={cat.icon} /></span>
      <span>{cat.name}{cat.id.startsWith('shared:') && '（ふたり）'}</span>
      <span className="amt">{yen(value)}</span>
      <span className="pct">{value && value / total < 0.005 ? '<1' : Math.round(value * 100 / (total || 1))}%</span>
      <span className="sr-only">の{label}明細を表示</span>
      <IconChevronRight />
    </button>
  )
}

export function AnalysisPanel({
  personal, categories, view, currentMonth, onView, onOpenEntries, onMoveMonth, onToday, joint, ...trend
}: AnalysisPanelProps) {
  const { expenses, viewMonth, budgetPolicies } = trend
  const year = viewMonth.slice(0, 4)
  const savings = view === 'savings'
  const [showAccount, setShowAccount] = useState(false)
  const account = savings && !personal && showAccount
  const annual = savings || view === 'annualExpense' || view === 'annualIncome'
  const kind = view === 'income' || view === 'annualIncome' ? 'income' : 'expense'
  const label = kind === 'income' ? '収入' : '支出'
  const period = annual ? year : viewMonth
  const filters = filtersForPeriod(period, kind)
  const list = savings ? [] : filterExpenses(expenses, categories, filters)
  const total = list.reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0)
  const parts = categoryTotals(list, categories)
  const used = new Set(parts.map(part => part.cat.id))
  const unused = inputCategories(categories, kind, personal).filter(cat => !used.has(cat.id))
  const rows = savings && !account ? savingsForYear(expenses, year, currentMonth) : []
  const monthly = annual ? [] : expenses.filter(e => monthKeyOf(e.date) === viewMonth)
  const details = useRef<HTMLDivElement>(null)
  const openMonth = (month: string) => onOpenEntries(filtersForMonth(month))
  const openCategory = (category: string) => onOpenEntries({ ...filters, category })
  const showSection = (selector: string) => {
    details.current?.querySelector(selector)?.scrollIntoView({ block: 'start' })
  }

  useLayoutEffect(() => {
    if (details.current) details.current.scrollTop = 0
  }, [period, view])

  return (
    <section id="panel-analysis" className="panel">
      <GlassTabs aria-label="グラフの種類" className="glass-tabs-full analysis-views"
        highlightClassName="dock-selection" value={view} onValueChange={onView} options={views} />
      {savings && !personal && (
        <div className="ledger-view savings-source" role="group" aria-label="貯金額の表示">
          <button type="button" aria-pressed={!showAccount} onClick={() => setShowAccount(false)}>収支の累計</button>
          <button type="button" aria-pressed={showAccount} onClick={() => setShowAccount(true)}>共同口座</button>
        </div>
      )}
      {(!account || joint.account) && <header className="analysis-period">
        {view === 'expense' && <button className="text-action" type="button" onClick={() => showSection('.trend-card')}>推移</button>}
        {account && <button type="button" className="text-action" onClick={() => joint.onOpen({ type: 'config', previous: joint.account!.config })}>口座設定</button>}
        <MonthNavigation month={viewMonth} annual={annual} onMove={onMoveMonth} onToday={onToday} />
        {view === 'expense' && !personal && (
          <button className="text-action" type="button" onClick={() => showSection('#burden-card')}>負担比</button>
        )}
      </header>}

      {account ? <JointAccountPanel {...joint} viewMonth={viewMonth} /> : savings ? <SavingsChart rows={rows} onMonth={openMonth} /> : (
        <div id="donut-area">
          {total ? <CategoryChart parts={parts} total={total} label={label} /> :
            <p className="chart-empty">この{annual ? '年' : '月'}の{label}はまだありません。</p>}
          <button type="button" className="analysis-total" onClick={() => openCategory('')}>
            <span>合計 <small>{list.length}件</small></span>
            <span>{yen(total)}</span>
            <span className="sr-only">{label}の明細を表示</span>
            <IconChevronRight />
          </button>
        </div>
      )}

      {!account && <div className="analysis-scroll" ref={details} role="region" tabIndex={0}
        aria-label={savings ? '月別の貯金額と前月比' : 'カテゴリ別の' + label}>
        {savings ? <SavingsList rows={rows} onMonth={openMonth} /> : (
          <>
            <div className="legend">
              {parts.map(({ cat, value }) => <CategoryRow key={cat.id} cat={cat} value={value} total={total} label={label}
                onSelect={() => openCategory(cat.id)} />)}
              {unused.length > 0 && (
                <details key={view + period} className="unused-categories">
                  <summary>0円のカテゴリ（{unused.length}）</summary>
                  {unused.map(cat => <CategoryRow key={cat.id} cat={cat} value={0} total={total} label={label}
                    onSelect={() => openCategory(cat.id)} />)}
                </details>
              )}
            </div>
            {!annual && (personal || monthly.some(e => !isExpense(e))) && (
              <CashflowSummary entries={monthly} label="月間収支" />
            )}
            {view === 'expense' && !personal && (
              <BurdenSummary list={list} total={total} budgetPolicies={budgetPolicies} viewMonth={viewMonth} />
            )}
            {view === 'expense' && <TrendChart {...trend} />}
          </>
        )}
      </div>}
    </section>
  )
}
