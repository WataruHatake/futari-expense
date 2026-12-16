import { catById, payerName } from '@/lib/constants'
import { dateLabel, monthKeyOf, yen } from '@/lib/format'
import { splitLabel } from '@/lib/money'
import type { Expense, ExpenseCategory } from '@/lib/types'

import { CategoryIcon, IconChevronRight, IconReceipt } from './Icons'

interface ExpensesPanelProps {
  viewMonth: string
  expenses: readonly Expense[]
  categories: readonly ExpenseCategory[]
  onSelectExpense: (expense: Expense) => void
}

export function ExpensesPanel({ viewMonth, expenses, categories, onSelectExpense }: ExpensesPanelProps) {
  const list = expenses.filter((e) => monthKeyOf(e.date) === viewMonth)

  const groups: { date: string; dayTotal: number; items: Expense[] }[] = []
  for (const e of list) {
    const last = groups[groups.length - 1]
    if (!last || last.date !== e.date) {
      groups.push({ date: e.date, dayTotal: Number(e.amount) || 0, items: [e] })
    } else {
      last.dayTotal += Number(e.amount) || 0
      last.items.push(e)
    }
  }

  return (
    <section id="panel-expenses" className="panel">
      <h2 className="section-title" id="expense-summary">
        支出履歴 <span>{list.length}件</span>
      </h2>

      <div id="expense-list">
        {groups.map((group) => (
          <div key={group.date} className="day-section">
            <div className="day-head">
              <span>{dateLabel(group.date)}</span>
              {group.items.length > 1 && <span className="day-total">計 {yen(group.dayTotal)}</span>}
            </div>
            <div className="group-card">
              {group.items.map((e) => {
                const c = catById(e.category, categories)
                const title = e.title.trim() || c.name
                const memo = String(e.memo || '').trim()
                const sub = [title === c.name ? '' : c.name, payerName(e.payer)]
                  .filter(Boolean)
                  .join('・')
                return (
                  <button
                    key={e.id}
                    type="button"
                    className={e.amount >= 1_000_000 ? 'row long-amount' : 'row'}
                    data-expense={e.id}
                    onClick={() => onSelectExpense(e)}
                  >
                    <span className="category-icon" style={{ color: c.color }}>
                      <CategoryIcon id={c.id} emoji={c.emoji} />
                    </span>
                    <span className="row-main">
                      <span className="row-title">{title}</span>
                      {sub && <span className="row-sub">{sub}</span>}
                      {e.payer === 'split' && <span className="row-sub">{splitLabel(e)}</span>}
                      {memo && memo !== title && <span className="row-sub expense-memo">{memo}</span>}
                    </span>
                    <span className="row-amount">{yen(e.amount)}</span>
                    <IconChevronRight />
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      {list.length === 0 && (
        <div className="empty" id="expense-empty">
          <IconReceipt strokeWidth={1.6} />
          <p>
            この月の支出はまだありません。
            <br />
            右下の＋ボタンから記録できます。
          </p>
        </div>
      )}
    </section>
  )
}
