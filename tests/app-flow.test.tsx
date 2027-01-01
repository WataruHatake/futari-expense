import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import App from '@/App'
import { createMockFirebaseService, installMatchMedia, makeMemoryStorage } from './helpers/mock-service'
import { flush, startTestApp } from './helpers/start-app'

describe('支出・予定のCRUDと書き込み制御', () => {
  it('支出の保存失敗で下書きを保持し、遅延中の連打でも1回だけ保存する', async () => {
    const app = await startTestApp()
    fireEvent.click(app.byId('fab')!)
    app.input('f-amount', '780')
    app.input('f-title', '買い物')
    app.input('f-memo', '夕食')

    app.mock.failNextWrite()
    fireEvent.click(app.byId('f-save')!)
    await flush()

    expect(app.byId('sheet')).toBeInTheDocument()
    expect(app.byId<HTMLInputElement>('f-title')!.value).toBe('買い物')
    expect(app.byId<HTMLTextAreaElement>('f-memo')!.value).toBe('夕食')
    expect(app.byId<HTMLInputElement>('f-amount')!.value).toBe('780')
    expect(app.byId('f-error')!.textContent).toMatch(/権限/)
    expect(app.mock.records.expenses.size).toBe(0)

    const pending = app.mock.holdNextWrite()
    fireEvent.click(app.byId('f-save')!)
    expect(app.byId<HTMLButtonElement>('f-save')!.disabled).toBe(true)
    expect(app.byId('f-error')!.textContent).toMatch(/中/)
    fireEvent.click(app.byId('f-save')!)
    expect(app.mock.writes.length).toBe(2)

    pending.release()
    await flush()
    expect(app.byId('sheet')).toBeNull()
    const [expense] = [...app.mock.records.expenses.values()]
    expect(expense.amount).toBe(780)
    expect(expense.title).toBe('買い物')
    expect(expense.memo).toBe('夕食')
  })

  it('旧メモをタイトルに引き継ぎ、新しいメモと分けて表示・保存する', async () => {
    const oldMemo = '買い出し\n明細'
    const app = await startTestApp({
      records: {
        expenses: { old: { date: '2026-12-06', category: 'food', amount: 800, payer: 'wataru', memo: oldMemo } },
      },
    })
    const row = () => document.querySelector<HTMLElement>('[data-expense="old"]')!
    expect(row().querySelector('.row-title')!.textContent).toBe(oldMemo)
    expect(row().querySelector('.expense-memo')).toBeNull()

    fireEvent.click(row())
    expect(app.byId<HTMLInputElement>('f-title')!.value).toBe('買い出し 明細')
    expect(app.byId<HTMLTextAreaElement>('f-memo')!.value).toBe('')
    app.input('f-memo', '立替\n領収書あり')
    fireEvent.click(app.byId('f-save')!)
    await flush()

    const saved = app.mock.records.expenses.get('old')!
    expect(saved.title).toBe(oldMemo)
    expect(saved.memo).toBe('立替\n領収書あり')
    expect(row().querySelector('.expense-memo')!.textContent).toBe('立替\n領収書あり')
  })

  it('送信中に閉じて新規フォームを開いても、先の送信完了で新フォームを閉じない', async () => {
    const app = await startTestApp()
    fireEvent.click(app.byId('fab')!)
    app.input('f-amount', '100')
    app.input('f-memo', 'first')
    const pending = app.mock.holdNextWrite()
    fireEvent.click(app.byId('f-save')!)
    expect(app.byId('f-cancel')!.textContent).toMatch(/送信は継続/)
    fireEvent.click(app.byId('f-cancel')!)

    fireEvent.click(app.byId('fab')!)
    app.input('f-amount', '200')
    app.input('f-memo', 'second')

    pending.release()
    await flush()

    expect(app.byId('sheet')).toBeInTheDocument()
    expect(app.byId<HTMLInputElement>('f-amount')!.value).toBe('200')
    expect(app.byId<HTMLTextAreaElement>('f-memo')!.value).toBe('second')
    expect(app.mock.records.expenses.size).toBe(1)
  })

  it('割合・負担額の入力エラーで下書きを保ち、有効な値だけ補完して保存できる', async () => {
    const app = await startTestApp()
    fireEvent.click(app.byId('fab')!)
    app.input('f-amount', '1001')
    fireEvent.click(document.querySelector('#f-payers [data-pick="split"]')!)
    fireEvent.click(document.querySelector('#f-splitmodes [data-pick="percent"]')!)

    app.input('f-pct-w', '60')
    expect(app.byId<HTMLInputElement>('f-pct-y')!.value).toBe('40')
    app.input('f-pct-w', '10.5')
    expect(app.byId<HTMLInputElement>('f-pct-y')!.value).toBe('40')
    fireEvent.click(app.byId('f-save')!)
    expect(app.byId('f-error')!.textContent).toMatch(/割合/)

    fireEvent.click(document.querySelector('#f-splitmodes [data-pick="amount"]')!)
    app.input('f-amt-w', '0')
    expect(app.byId<HTMLInputElement>('f-amt-y')!.value).toBe('1001')
    app.input('f-amt-y', '-1')
    fireEvent.click(app.byId('f-save')!)
    expect(app.byId('f-error')!.textContent).toMatch(/負担額/)

    app.input('f-amt-y', '501')
    fireEvent.click(app.byId('f-save')!)
    await flush()
    const [saved] = [...app.mock.records.expenses.values()]
    expect(saved.splitAmtWataru).toBe(500)
    expect(saved.splitAmtYuna).toBe(501)
  })

  it('予定の追加・編集・2段階削除（失敗後リトライ含む）ができる', async () => {
    const app = await startTestApp()
    app.selectTab('予定')
    fireEvent.click(app.byId('fab')!)
    app.input('p-title', '夕食')
    fireEvent.click(app.byId('p-save')!)
    await flush()

    const [id] = [...app.mock.records.plans.keys()]
    fireEvent.click(document.querySelector(`[data-plan="${id}"]`)!)
    app.input('p-title', '昼食')
    fireEvent.click(app.byId('p-save')!)
    await flush()
    expect(app.mock.records.plans.get(id)!.title).toBe('昼食')

    fireEvent.click(document.querySelector(`[data-plan="${id}"]`)!)
    fireEvent.click(app.byId('p-delete')!)
    expect(app.mock.records.plans.size).toBe(1)

    app.mock.failNextWrite()
    fireEvent.click(app.byId('p-delete')!)
    await flush()
    expect(app.mock.records.plans.size).toBe(1)
    expect(app.byId('p-error')!.textContent).toMatch(/権限/)

    fireEvent.click(app.byId('p-delete')!)
    await flush()
    expect(app.mock.records.plans.size).toBe(0)
    expect(app.byId('sheet')).toBeNull()
  })
})

describe('予算・負担比・分析', () => {
  it('支出の残り予算に繰り越しを含め、内訳から適用中の予算を確認できる', async () => {
    const app = await startTestApp({
      records: {
        settings: { main: { budget: 30000, leftoverMode: 'carry', startMonth: '2026-11' } },
        expenses: {
          old: { date: '2026-11-05', amount: 20000, category: 'food', payer: 'yuna' },
          current: { date: '2026-12-03', amount: 10000, category: 'food', payer: 'wataru' },
        },
      },
    })
    expect(app.byId('b-remain')).toHaveTextContent('¥30,000')
    expect(app.byId('b-goal')).toHaveTextContent('¥40,000')
    expect(app.byId('b-pct')).toHaveTextContent('25%')
    expect(app.byId('warnings')).toHaveTextContent('超過の見込み')
    fireEvent.click(document.querySelector('.budget-details summary')!)
    expect(app.byId('budget-contributions')).toHaveTextContent(/わたる.*¥15,000.*ゆな.*¥15,000/)
    fireEvent.click(screen.getByRole('button', { name: '予算を変更する' }))
    app.input('set-budget', '12345')
    expect(app.byId('b-goal')).toHaveTextContent('¥40,000')
    expect(app.byId('set-ratio-preview')).toHaveTextContent('¥6,173')
    app.selectTab('予定')
    expect(app.byId('b-goal')).toBeNull()
    app.selectTab('収支')
    expect(app.byId('b-remain')).toHaveTextContent('¥30,000')
  })

  it('予算未設定でも支出を合計し、設定後の超過分を正の金額と見出しで区別する', async () => {
    const app = await startTestApp({
      records: {
        expenses: { a: { date: '2026-12-03', amount: 12000, category: 'food', payer: 'wataru' } },
      },
    })
    expect(app.byId('b-spent')).toHaveTextContent('¥12,000')
    fireEvent.click(app.byId('btn-goto-settings')!)
    app.input('set-budget', '10000')
    fireEvent.click(app.byId('btn-save-settings')!)
    await flush()
    app.selectTab('収支')
    expect(screen.getByRole('heading', { name: '予算オーバー' })).toBeInTheDocument()
    expect(app.byId('b-remain')).toHaveTextContent('¥2,000')
    expect(app.byId('b-pct')).toHaveTextContent('120%')
  })

  it('旧予算を保持しつつ月別予算と負担比を保存し、同期通知で下書きを失わない', async () => {
    const app = await startTestApp({
      records: {
        settings: { main: { budget: 30000, leftoverMode: 'save', startMonth: '2026-11' } },
        expenses: { a: { date: '2026-11-10', amount: 20000, payer: 'wataru', category: 'food' } },
      },
    })
    app.selectTab('設定')
    expect(app.byId('set-savings')!.textContent).toBe('¥10,000')
    expect(app.byId<HTMLInputElement>('set-budget')!.value).toBe('30000')

    app.input('set-budget', '40000')
    app.input('set-ratio-wataru', '2')
    app.mock.notify('expenses')
    app.mock.notify('settings')
    expect(app.byId<HTMLInputElement>('set-budget')!.value).toBe('40000')
    expect(app.byId<HTMLInputElement>('set-ratio-wataru')!.value).toBe('2')
    expect(app.byId('set-ratio-preview')!.textContent).toMatch(/¥26,667.*¥13,333/)

    fireEvent.click(app.byId('btn-save-settings')!)
    await flush()

    const saved = app.mock.records.settings.get('main')!
    expect(saved.budget).toBe(30000)
    expect(saved.budgetHistory!['2026-12']!.budget).toBe(40000)
    expect(saved.budgetHistory!['2026-12']!.ratio).toEqual({ wataru: 2, yuna: 1 })
    expect(app.byId('b-goal')!.textContent).toBe('¥40,000')
    expect(app.byId('budget-contributions')!.textContent).toMatch(/わたる[^¥]*¥26,667.*ゆな[^¥]*¥13,333/)

    fireEvent.click(app.byId('prev-month')!)
    expect(app.byId('b-goal')!.textContent).toBe('¥30,000')
  })

  it('負担比タブで設定した目標比に合わせた負担額の目安を表示する', async () => {
    const app = await startTestApp({
      records: {
        expenses: {
          dec: { date: '2026-12-10', amount: 30000, category: 'food', payer: 'wataru' },
        },
        settings: {
          main: {
            budgetHistory: { '2026-12': { budget: 80000, leftoverMode: 'carry', ratio: { wataru: 2, yuna: 1 } } },
          },
        },
      },
    })
    app.selectTab('分析')
    fireEvent.click(screen.getByRole('radio', { name: '負担比' }))
    const guide = document.querySelector('.contribution-guide')!.textContent!
    expect(guide).toMatch(/ゆなが今後の支出をあと15,000円分負担すると、目標比になります/)
    expect(guide).not.toMatch(/精算|送金/)
  })
})

describe('予定カレンダー・複数日帯・祝日・横フリック', () => {
  it('予定は左のカレンダーで開き、右のタスクに切り替えても選択日と予定が残る', async () => {
    const app = await startTestApp({
      records: { plans: { dinner: { date: '2026-12-19', title: '食事会', who: 'both' } } },
    })
    app.selectTab('予定')
    const group = screen.getByRole('radiogroup', { name: '予定の表示方法' })
    const views = within(group).getAllByRole('radio')
    expect(views.map(view => view.textContent)).toEqual(['カレンダー', 'タスク'])
    expect(views[0]).toBeChecked()
    expect(app.byId('cal-grid')).toBeInTheDocument()
    fireEvent.click(document.querySelector('[data-day="2026-12-19"]')!)
    fireEvent.click(views[1])
    expect(views[1]).toBeChecked()
    expect(app.byId('plan-list')).toHaveTextContent('食事会')
    expect(app.byId('cal-grid')).toBeNull()
    fireEvent.click(views[0])
    expect(app.byId('cal-detail')).toHaveTextContent('食事会')
  })

  it('複数日予定の帯を週ごとにつなぎ、祝日表示・日付選択・下部月切替が連動する', async () => {
    const app = await startTestApp({
      records: {
        plans: {
          trip: {
            date: '2026-12-31',
            endDate: '2027-01-02',
            title: '温泉旅行',
            who: 'both',
            time: '10:30',
            plannedBudget: 35000,
          },
        },
      },
    })
    app.selectTab('予定')

    // 2026年12月のカレンダーで翌月の祝日（元日）が見える
    expect(document.querySelector('[data-day="2027-01-01"] .cal-holiday')!.textContent).toBe('元日')

    // 帯が12/31〜1/2にかかっている
    const band = document.querySelector<HTMLElement>('[data-range-plan="trip"]')!
    expect(band.getAttribute('data-range-start')).toBe('2026-12-31')
    expect(band.getAttribute('data-range-end')).toBe('2027-01-02')
    expect(band.style.gridColumn).toBe('5 / 8')

    // 下部月切替ボタンで翌月へ移動し、ラベルと選択日が揃う
    fireEvent.click(app.byId('cal-next-month')!)
    expect(app.byId('month-label')!.textContent).toBe('2027年1月')
    expect(app.byId('cal-month-label')!.textContent).toBe('2027年1月')
    expect(document.querySelector('#cal-grid .sel')!.getAttribute('data-day')).toBe('2027-01-01')

    // 斜め横フリックでさらに次月へ移動、短い動きや縦スクロールでは移動しない
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 402 })
    const grid = app.byId('cal-grid')!
    const sendPointer = (type: string, init: Record<string, unknown>) => {
      const { timeStamp, ...rest } = init
      const evt = new Event(type, { bubbles: true, cancelable: true })
      Object.assign(evt, { pointerType: 'touch', pointerId: 1, isPrimary: true, clientX: 200, clientY: 200, ...rest })
      Object.defineProperty(evt, 'timeStamp', { configurable: true, value: timeStamp ?? 100 })
      grid.dispatchEvent(evt)
    }
    act(() => {
      sendPointer('pointerdown', { timeStamp: 100 })
      sendPointer('pointermove', { clientX: 156, clientY: 228, timeStamp: 150 })
      expect(grid.style.transform).toBe('')
      sendPointer('pointerup', { clientX: 100, clientY: 265, timeStamp: 220 })
      expect(grid.style.transform).toBe('')
    })
    expect(app.byId('cal-month-label')!.textContent).toBe('2027年2月')

    // 縦スクロール開始は無視される
    act(() => {
      sendPointer('pointerdown', { timeStamp: 300 })
      sendPointer('pointermove', { clientX: 198, clientY: 225, timeStamp: 350 })
      sendPointer('pointerup', { clientX: 110, clientY: 230, timeStamp: 420 })
    })
    expect(app.byId('cal-month-label')!.textContent).toBe('2027年2月')
  })
})

describe('テーマ・12パレット・再読み込み・エクスポート・認証セキュリティ', () => {
  it('端末がダークで保存済みの設定がライトなら、初回の認証後も次回の起動時も段階的に明るくする', async () => {
    installMatchMedia(true)
    const storage = makeMemoryStorage()
    storage.setItem('futari-expense.display.v1.alpha', JSON.stringify({ theme: 'light', palette: 'blue-horizon' }))
    const root = document.documentElement
    const launch = () => {
      // index.html paints the dark system background before the JS bundle runs.
      root.dataset.colorScheme = 'dark'
      root.classList.remove('soften-light')
      return render(<App service={createMockFirebaseService().service} storage={storage} disableToaster />)
    }
    const first = launch()
    expect(root.dataset.colorScheme).toBe('dark')
    await flush()
    expect(root.dataset.theme).toBe('blue-horizon-light')
    expect(root).toHaveClass('soften-light')
    expect(storage.getItem('futari-expense.launch-theme.v1')).toBe('light')
    first.unmount()

    launch()
    expect(document.getElementById('screen-loading')).toBeInTheDocument()
    expect(root.dataset.colorScheme).toBe('light')
    expect(root).toHaveClass('soften-light')
    await flush()
    expect(root.dataset.theme).toBe('blue-horizon-light')
  })

  it('ダーク指定は端末がライトでも読み込み中から維持し、ログアウト時は端末の設定に戻す', async () => {
    installMatchMedia(false)
    const storage = makeMemoryStorage()
    storage.setItem('futari-expense.launch-theme.v1', 'dark')
    storage.setItem('futari-expense.display.v1.alpha', JSON.stringify({ theme: 'dark' }))
    const mock = createMockFirebaseService()
    const root = document.documentElement
    render(<App service={mock.service} storage={storage} disableToaster />)
    expect(document.getElementById('screen-loading')).toBeInTheDocument()
    expect(root.dataset.colorScheme).toBe('dark')
    await flush()
    expect(root.dataset.colorScheme).toBe('dark')
    expect(root).not.toHaveClass('soften-light')
    mock.switchUser(null)
    await flush()
    expect(root.dataset.colorScheme).toBe('light')
    expect(storage.getItem('futari-expense.launch-theme.v1')).toBe('auto')
  })

  it('保存領域が使えない場合も端末の配色で開ける', async () => {
    const blocked = () => { throw new Error('blocked') }
    const app = await startTestApp({ storage: { getItem: blocked, setItem: blocked }, darkMode: true })
    expect(app.byId('screen-app')).toBeInTheDocument()
    expect(document.documentElement.dataset.colorScheme).toBe('dark')
    expect(document.documentElement).not.toHaveClass('soften-light')
  })

  it('12種のカラーパレットと表示モードをアカウントごとに保存・復元する', async () => {
    const storage = makeMemoryStorage()
    const app = await startTestApp({ storage })
    app.selectTab('設定')

    expect(document.documentElement.getAttribute('data-palette')).toBe('original')
    fireEvent.click(app.byId('palette-cotton-bloom')!)
    expect(document.documentElement.getAttribute('data-palette')).toBe('cotton-bloom')
    expect(document.documentElement.getAttribute('data-theme')).toBe('cotton-bloom-light')

    app.media.setDarkMode(true)
    expect(document.documentElement.getAttribute('data-color-scheme')).toBe('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(document.documentElement.getAttribute('data-theme')).toBe('cotton-bloom-dark')

    // 別アカウントに切替えると初期パレットに戻る
    app.mock.switchUser({ uid: 'beta', email: 'beta@example.test' })
    await flush()
    expect(document.documentElement.getAttribute('data-palette')).toBe('original')

    // 元のアカウントに戻すと復元される
    app.mock.switchUser({ uid: 'alpha', email: 'alpha@example.test' })
    await flush()
    expect(document.documentElement.getAttribute('data-palette')).toBe('cotton-bloom')
  })

  it('再読み込みは未保存下書き・送信中・デモモードで適切にガードされる', async () => {
    const onReload = vi.fn()
    const onConfirm = vi.fn(() => false)
    const app = await startTestApp({
      onReload,
      onConfirm,
      href: 'https://example.test/futari-expense/?filter=food#settings',
    })
    app.selectTab('設定')

    // 変更なしなら確認せず即リロード
    fireEvent.click(app.byId('btn-reload-page')!)
    expect(onConfirm).not.toHaveBeenCalled()
    expect(onReload).toHaveBeenCalledTimes(1)
    const nextUrl = new URL(onReload.mock.calls[0][0])
    expect(nextUrl.searchParams.get('filter')).toBe('food')
    expect(nextUrl.searchParams.get('_reload')).toMatch(/^\d+$/)
    expect(nextUrl.hash).toBe('#settings')

    // 未保存の予算下書きがあると確認ダイアログが出る
    app.input('set-budget', '24000')
    fireEvent.click(app.byId('btn-reload-page')!)
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onReload).toHaveBeenCalledTimes(1)

    // 送信中はリロードボタンもエクスポートボタンも無効
    const write = app.mock.holdNextWrite()
    fireEvent.click(app.byId('btn-save-settings')!)
    expect(app.byId<HTMLButtonElement>('btn-reload-page')!.disabled).toBe(true)
    expect(app.byId<HTMLButtonElement>('export-json')!.disabled).toBe(true)
    write.release()
    await flush()
    expect(app.byId<HTMLButtonElement>('btn-reload-page')!.disabled).toBe(false)
    expect(app.byId<HTMLButtonElement>('export-json')!.disabled).toBe(false)
  })

  it('権限エラーと別アカウント切替時はキャッシュ記録を隠し、全ソースのサーバー応答を待つ', async () => {
    const app = await startTestApp({
      records: {
        expenses: { old: { date: '2026-12-06', amount: 500, category: 'food', payer: 'wataru', memo: 'old' } },
      },
    })
    expect(app.byId('screen-app')).toBeInTheDocument()
    fireEvent.click(document.querySelector('[data-expense="old"]')!)
    expect(app.byId('sheet')).toBeInTheDocument()

    // 権限剥奪でアプリもダイアログも閉じる
    app.mock.revokeReadPermission()
    await flush()
    expect(app.byId('screen-app')).toBeNull()
    expect(app.byId('sheet')).toBeNull()
    expect(app.byId('screen-load-error')).toBeInTheDocument()

    // キャッシュスナップショットだけでは開かない
    app.mock.cachedSnapshots = true
    fireEvent.click(app.byId('btn-retry-load')!)
    await flush()
    expect(app.byId('screen-app')).toBeNull()

    // サーバー応答で3ソースそろったら表示される
    app.mock.cachedSnapshots = false
    app.mock.notify('expenses')
    app.mock.notify('plans')
    expect(app.byId('screen-app')).toBeNull()
    app.mock.notify('settings')
    expect(app.byId('screen-app')).toBeInTheDocument()
  })

  it('デモモードはセッション限定で動作し、終了でログイン画面に戻る', async () => {
    const app = await startTestApp({ user: null })
    expect(app.byId('screen-login')).toBeInTheDocument()
    fireEvent.click(app.byId('btn-demo-login')!)
    await flush()
    expect(app.byId('screen-app')).toBeInTheDocument()
    expect(app.byId('demo-banner')).toBeInTheDocument()
    expect(document.querySelectorAll('[data-expense]').length).toBeGreaterThan(0)

    fireEvent.click(app.byId('btn-exit-demo')!)
    expect(app.byId('screen-login')).toBeInTheDocument()
  })

  it('他端末で削除済みの支出を更新すると競合エラーを表示し、別アカウント切替時の旧完了で新フォームを閉じない', async () => {
    const app = await startTestApp({
      records: {
        expenses: { target: { date: '2026-12-06', amount: 100, category: 'food', payer: 'wataru', title: 'お茶' } },
      },
    })
    fireEvent.click(document.querySelector('[data-expense="target"]')!)
    app.mock.records.expenses.delete('target')
    app.mock.notify('expenses')
    app.input('f-amount', '200')
    fireEvent.click(app.byId('f-save')!)
    await flush()
    expect(app.byId('sheet')).toBeInTheDocument()
    expect(app.byId('f-error')!.textContent).toMatch(/削除/)
    fireEvent.click(app.byId('f-cancel')!)

    // 送信中にアカウント切替 → 新アカウントでフォームを開いても旧完了で閉じない
    fireEvent.click(app.byId('fab')!)
    app.input('f-amount', '1200')
    app.input('f-memo', 'first')
    const pending = app.mock.holdNextWrite()
    fireEvent.click(app.byId('f-save')!)
    app.mock.switchUser({ uid: 'beta', email: 'beta@example.test' })
    await flush()
    app.mock.notify('expenses')
    app.mock.notify('plans')
    app.mock.notify('settings')
    await flush()
    fireEvent.click(app.byId('fab')!)
    app.input('f-amount', '3400')
    app.input('f-memo', 'second')
    pending.release()
    await flush()
    expect(app.byId('sheet')).toBeInTheDocument()
    expect(app.byId<HTMLTextAreaElement>('f-memo')!.value).toBe('second')
  })

  it('分析用JSONをダウンロードでき、個人情報を含まない', async () => {
    const capturedBlobs: { name: string; blob: Blob }[] = []
    const origCreate = URL.createObjectURL
    const origRevoke = URL.revokeObjectURL
    const blobMap = new Map<string, Blob>()
    URL.createObjectURL = ((b: Blob) => {
      const id = `blob:test-${blobMap.size}`
      blobMap.set(id, b)
      return id
    }) as typeof URL.createObjectURL
    URL.revokeObjectURL = (() => {}) as typeof URL.revokeObjectURL
    const origClick = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      const blob = blobMap.get(this.getAttribute('href') || '')
      if (blob) capturedBlobs.push({ name: this.download, blob })
    }

    try {
      const app = await startTestApp({
        user: { uid: 'private-uid', email: 'personal@example.test' },
        records: {
          expenses: {
            lunch: { date: '2026-11-20', amount: 1001, category: 'food', payer: 'split', memo: '夕食' },
          },
          plans: {
            trip: { date: '2026-12-31', endDate: '2027-01-02', title: '温泉旅行', who: 'both', plannedBudget: 35000 },
          },
          settings: { main: { budget: 30000, leftoverMode: 'save', startMonth: '2026-11' } },
        },
      })
      fireEvent.click(document.querySelector('.ledger-switch button:last-child')!)
      await flush()
      fireEvent.click(document.querySelector('.personal-setup .pick')!)
      await flush()
      fireEvent.click(app.byId('fab')!)
      fireEvent.click(document.querySelector('.entry-kind input[value="income"]')!)
      app.input('f-amount', '312345')
      app.input('f-title', '非公開の給与明細')
      app.input('f-memo', '非公開のメモ')
      fireEvent.click(app.byId('f-save')!)
      await flush()
      expect(app.byId('personal-income')).toHaveTextContent('¥312,345')
      app.selectTab('設定')
      fireEvent.click(app.byId('export-json')!)
      expect(capturedBlobs).toHaveLength(1)
      expect(capturedBlobs[0].name).toMatch(/^futari-expense-2026-12-06\.json$/)
      const text = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsText(capturedBlobs[0].blob)
      })
      expect(text).not.toMatch(/personal@example\.test|private-uid|312345|非公開/)
      const json = JSON.parse(text)
      expect(json.schemaVersion).toBe(2)
      expect(json.incomes).toEqual([])
      expect(json.expenses[0].paidBy).toEqual({ wataru: 501, yuna: 500 })
      expect(json.plans[0].plannedBudget).toBe(35000)
      app.selectTab('収支')
      await flush()
      expect(app.byId('personal-income')).toHaveTextContent('¥312,345')
    } finally {
      URL.createObjectURL = origCreate
      URL.revokeObjectURL = origRevoke
      HTMLAnchorElement.prototype.click = origClick
    }
  })
})

describe('支出カテゴリと画面の設定', () => {
  it('支出の下書きを保ったまま線画付きカテゴリを作り、削除後も明細・分析を維持して復元できる', async () => {
    const app = await startTestApp({ records: { settings: { main: { budget: 30000 } } } })
    fireEvent.click(app.byId('fab')!)
    app.input('f-amount', '3500')
    app.input('f-title', 'ドッグフード')
    fireEvent.click(screen.getByText('追加・編集'))
    fireEvent.click(screen.getByText('カテゴリを追加'))
    app.input('category-name', ' 犬のごはん ')
    fireEvent.click(screen.getByLabelText('ペットのアイコン'))
    fireEvent.click(screen.getByText('追加する'))
    await flush()
    const settings = () => app.mock.records.settings.get('main')!
    const [id] = Object.keys(settings().expenseCategories!)
    expect(settings().expenseCategories![id]).toMatchObject({ name: '犬のごはん', icon: 'pet', archived: false })
    expect(settings().budget).toBe(30000)
    expect(document.querySelector('#f-cats .active')).toHaveTextContent('犬のごはん')
    expect(app.byId('f-amount')).toHaveValue('3500')
    fireEvent.click(app.byId('f-save')!)
    await flush()
    const [expense] = [...app.mock.records.expenses.values()]
    expect(expense).toMatchObject({ category: id, amount: 3500, title: 'ドッグフード' })
    app.selectTab('設定')
    app.input('set-budget', '45000')
    fireEvent.click(document.querySelector('.category-settings summary')!)
    fireEvent.click(screen.getByText('犬のごはん'))
    fireEvent.click(screen.getByText('このカテゴリを削除'))
    expect(settings().expenseCategories![id].archived).toBe(false)
    fireEvent.click(screen.getByText('もう一度押すと削除します'))
    await flush()
    expect(settings().expenseCategories![id].archived).toBe(true)
    expect(app.byId('set-budget')).toHaveValue('45000')
    app.selectTab('分析')
    expect(document.querySelector('.legend-row')).toHaveTextContent('犬のごはん')
    expect(document.querySelector('.legend-row [data-icon="pet"]')).toBeInTheDocument()
    expect(document.querySelector('.legend-row')).toHaveTextContent('¥3,500')
    app.selectTab('収支')
    expect(app.byId('expense-list')).toHaveTextContent('犬のごはん')
    fireEvent.click(app.byId('fab')!)
    expect(app.byId('f-cats')).not.toHaveTextContent('犬のごはん')
    fireEvent.click(app.byId('f-cancel')!)
    fireEvent.click(document.querySelector('[data-expense]')!)
    expect(document.querySelector('#f-cats .active')).toHaveTextContent('犬のごはん（削除済み）')
    fireEvent.click(app.byId('f-cancel')!)
    app.selectTab('設定')
    fireEvent.click(document.querySelector('.category-settings summary')!)
    fireEvent.click(document.querySelector('.archived-categories summary')!)
    fireEvent.click(screen.getByLabelText('犬のごはんを復元'))
    await flush()
    expect(settings().expenseCategories![id]).toMatchObject({ name: '犬のごはん', icon: 'pet', archived: false })
    expect([...app.mock.records.expenses.values()]).toEqual([expense])
  })

  it('カテゴリの重複を防ぎ、保存失敗時も選んだ線画と入力を保つ', async () => {
    const app = await startTestApp()
    app.selectTab('設定')
    fireEvent.click(document.querySelector('.category-settings summary')!)
    fireEvent.click(screen.getByText('カテゴリを追加'))
    app.input('category-name', '食事')
    fireEvent.click(screen.getByText('追加する'))
    expect(screen.getByRole('alert')).toHaveTextContent('外食費')
    app.input('category-name', '外食費')
    fireEvent.click(screen.getByText('追加する'))
    expect(screen.getByRole('alert')).toHaveTextContent('同じ名前')
    app.input('category-name', '家族')
    expect(app.mock.writes).toHaveLength(0)
    expect(app.byId('category-emoji')).toBeNull()
    fireEvent.click(screen.getByLabelText('ゲームのアイコン'))
    app.mock.failNextWrite()
    fireEvent.click(screen.getByText('追加する'))
    await flush()
    expect(app.byId('category-name')).toHaveValue('家族')
    expect(screen.getByLabelText('ゲームのアイコン')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('権限')
    fireEvent.click(screen.getByText('追加する'))
    await flush()
    expect(document.querySelector('.category-manager')).toHaveTextContent('家族')
    expect(screen.getByText('家族').closest('button')?.querySelector('[data-icon="game"]')).toBeInTheDocument()
  })

  it('起動タブを4択から選び直し、端末のアカウントごとに復元する', async () => {
    const storage = makeMemoryStorage()
    const app = await startTestApp({ storage })
    app.selectTab('設定')
    expect(app.byId('palette-original')!.parentElement).toHaveTextContent('Jade Breeze')
    expect(app.byId('palette-monochrome')!.parentElement).toHaveTextContent('Silver Ink')
    expect(document.querySelectorAll('input[name="startTab"]')).toHaveLength(4)
    const plans = document.querySelector('input[name="startTab"][value="plans"]')!
    fireEvent.click(plans)
    expect(plans).toBeChecked()
    expect(app.byId('panel-settings')).toBeInTheDocument()
    app.unmount()
    const reloaded = await startTestApp({ storage })
    expect(reloaded.byId('panel-plans')).toBeInTheDocument()
    expect(reloaded.byId('cal-grid')).toBeInTheDocument()
    reloaded.mock.switchUser({ uid: 'beta' })
    await flush()
    expect(reloaded.byId('panel-expenses')).toBeInTheDocument()
  })

  it('月をまたぐ期間と縦横を切り替えても、月ごとの支出と目標が一致する', async () => {
    const app = await startTestApp({
      records: {
        expenses: {
          a: { date: '2026-11-12', amount: 23000, category: 'food', payer: 'wataru' },
          b: { date: '2026-12-01', amount: 16000, category: 'food', payer: 'yuna' },
          c: { date: '2026-12-25', amount: 14000, category: 'other', payer: 'yuna' },
        },
        settings: { main: { budgetHistory: { '2026-11': { budget: 35000 }, '2026-12': { budget: 40000 } } } },
      },
    })
    app.selectTab('分析')
    expect(document.querySelectorAll('.trend-row')).toHaveLength(6)
    fireEvent.click(screen.getByLabelText('3か月'))
    expect(document.querySelectorAll('.trend-row')).toHaveLength(3)
    expect(document.querySelector('.trend-row:last-child b')).toHaveTextContent('¥30,000')
    fireEvent.click(screen.getByLabelText('縦棒'))
    expect(document.querySelectorAll('.trend-column')).toHaveLength(3)
    fireEvent.click(screen.getByLabelText('2026年11月の支出 ¥23,000、目標 ¥35,000'))
    expect(document.querySelector('.trend-detail')).toHaveTextContent('¥23,000')
    app.selectTab('収支')
    app.selectTab('分析')
    expect(document.querySelectorAll('.trend-column')).toHaveLength(3)
    fireEvent.click(app.byId('next-month')!)
    expect(document.querySelector('.trend-detail')).toHaveTextContent('2027年1月¥0')
    fireEvent.click(screen.getByLabelText('12か月'))
    expect(document.querySelectorAll('.trend-column')).toHaveLength(12)
    fireEvent.click(screen.getByLabelText('指定'))
    app.input('trend-start', '2025-12')
    expect(document.querySelectorAll('.trend-columns')).toHaveLength(2)
    app.input('trend-start', '2027-02')
    expect(screen.getByRole('alert')).toHaveTextContent('開始月以降')
    app.input('trend-start', '2026-12')
    app.input('trend-end', '2026-12')
    expect(document.querySelectorAll('.trend-column')).toHaveLength(1)
    expect(document.querySelector('.trend-detail')).toHaveTextContent('2026年12月¥30,000目標 ¥40,000')
  })

  it('予定入力に選択日を引き継ぎ、日付入力より先に予定名を置く', async () => {
    const app = await startTestApp()
    app.selectTab('予定')
    fireEvent.click(document.querySelector('[data-day="2026-12-19"]')!)
    fireEvent.click(app.byId('fab')!)
    expect(app.byId('sheet')!.querySelector('input')).toBe(app.byId('p-title'))
    expect(app.byId('p-date')).toHaveValue('2026-12-19')
    expect(app.byId('p-end-date')).toHaveValue('')
    expect(app.byId('p-time')).toHaveValue('')
  })
})
