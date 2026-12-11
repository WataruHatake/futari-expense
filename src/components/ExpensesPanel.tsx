import { catById, payerName } from '@/lib/constants'
import { dateLabel, monthKeyOf, yen } from '@/lib/format'
import { splitLabel } from '@/lib/money'
import type { Expense } from '@/lib/types'

import { IconReceipt } from './Icons'

interface ExpensesPanelProps {
  viewMonth: string
  expenses: readonly Expense[]
  onSelectExpense: (expense: Expense) => void
}

export function ExpensesPanel({ viewMonth, expenses, onSelectExpense }: ExpensesPanelProps) {
  const list = expenses.filter((e) => monthKeyOf(e.date) === viewMonth)
  const total = list.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)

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
      <p className="mini-summary" id="expense-summary">
        {list.length > 0 && (
          <>
            <b>{list.length}件</b> ／ 合計 <b>{yen(total)}</b>（タップで編集）
          </>
        )}
      </p>

      <div id="expense-list">
        {groups.map((group) => (
          <div key={group.date} className="day-section">
            <div className="day-head">
              <span>{dateLabel(group.date)}</span>
              <span className="day-total">{yen(group.dayTotal)}</span>
            </div>
            <div className="group-card">
              {group.items.map((e) => {
                const c = catById(e.category)
                const title = e.title.trim() || c.name
                const memo = String(e.memo || '').trim()
                const sub = [title === c.name ? '' : c.name, payerName(e.payer) + splitLabel(e)]
                  .filter(Boolean)
                  .join(' ・ ')
                return (
                  <button key={e.id} type="button" className="row" data-expense={e.id} onClick={() => onSelectExpense(e)}>
                    <span className="cat-dot" style={{ background: c.color }} />
                    <span className="row-main">
                      <span className="row-title">{title}</span>
                      {sub && <span className="row-sub">{sub}</span>}
                      {memo && memo !== title && <span className="row-sub expense-memo">{memo}</span>}
                    </span>
                    <span className="row-amount">{yen(e.amount)}</span>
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
