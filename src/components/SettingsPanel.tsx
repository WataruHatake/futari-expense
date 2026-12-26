import { CategoryManager, type CategoryProps } from '@/components/CategoryManager'
import { BudgetCard } from '@/components/BudgetCard'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { SoftGlassButton } from '@/components/SoftGlass'
import { budgetPeriod } from '@/lib/budget'
import { PALETTE_IDS, PALETTES } from '@/lib/constants'
import { currentMonthKey, monthLabel, parseWholeNumber, yen } from '@/lib/format'
import { splitByRatio, validRatio } from '@/lib/money'
import type {
  AppTab,
  AppUser,
  BudgetPolicy,
  DisplayPreferences,
  Expense,
  LeftoverMode,
  PaletteId,
  ThemeMode,
} from '@/lib/types'

export interface BudgetDraft {
  month: string
  amount: string
  mode: LeftoverMode
  wataru: string
  yuna: string
  dirty: boolean
}

interface SettingsPanelProps extends CategoryProps {
  viewMonth: string
  mode: 'demo' | 'firebase' | null
  demoOnly?: boolean
  user: AppUser | null
  expenses: readonly Expense[]
  budgetPolicies: readonly BudgetPolicy[]
  draft: BudgetDraft
  savingBudget: boolean
  settingsStatus: { text: string; kind: '' | 'pending' | 'error' | 'saved' }
  preferences: DisplayPreferences
  paletteOpen: boolean
  prefStatus: string
  exportReady: boolean
  exportStatus: string
  reloadDisabled: boolean
  now?: Date
  onChangeDraft: (patch: Partial<BudgetDraft>) => void
  onSaveBudget: () => void
  onChangeTheme: (theme: ThemeMode) => void
  onChangePalette: (palette: PaletteId) => void
  onTogglePaletteOpen: (open: boolean) => void
  onChangeStartTab: (tab: AppTab) => void
  onReloadPage: () => void
  onExportJson: () => void
  onLogout: () => void
}

const START_TAB_OPTIONS = [
  { value: 'expenses', label: '収支' },
  { value: 'plans', label: '予定' },
  { value: 'analysis', label: '分析' },
  { value: 'settings', label: '設定' },
] as const

export function SettingsPanel({
  categories,
  onSaveCategory,
  viewMonth,
  mode,
  user,
  expenses,
  budgetPolicies,
  draft,
  savingBudget,
  settingsStatus,
  preferences,
  paletteOpen,
  prefStatus,
  exportReady,
  exportStatus,
  reloadDisabled,
  now,
  onChangeDraft,
  onSaveBudget,
  onChangeTheme,
  onChangePalette,
  onTogglePaletteOpen,
  onChangeStartTab,
  onReloadPage,
  onExportJson,
  onLogout,
  demoOnly,
}: SettingsPanelProps) {
  const effectiveNow = now ?? new Date()
  const cur = currentMonthKey(effectiveNow)
  const parsedRatio = {
    wataru: parseWholeNumber(draft.wataru, 0),
    yuna: parseWholeNumber(draft.yuna, 0),
  }
  const parsedBudget = parseWholeNumber(draft.amount, 0)

  let ratioPreviewText = ''
  if (!validRatio(parsedRatio)) {
    ratioPreviewText = '負担比は0以上の整数で、少なくとも片方を1以上にしてください。'
  } else if (parsedBudget == null) {
    ratioPreviewText = '目標金額を入力すると、それぞれの負担額が表示されます。'
  } else {
    const shares = splitByRatio(parsedBudget, parsedRatio)
    ratioPreviewText = `目標の内訳：わたる ${yen(shares.wataru)} ／ ゆな ${yen(shares.yuna)}`
  }

  const startLabel = budgetPolicies.length ? monthLabel(budgetPolicies[0].month) : '未設定'
  const totalSavings = yen(budgetPeriod(budgetPolicies, expenses, cur, cur).savings)
  const statusClass =
    'saved-note' +
    (settingsStatus.kind === 'error' ? ' write-error' : settingsStatus.kind === 'pending' ? ' write-pending' : '')

  return (
    <section id="panel-settings" className="panel">
      <div className="card">
        <h2 className="app-h2">ふたりの予算</h2>
        <p className="sub" id="set-effective">
          {monthLabel(viewMonth)}から、次の変更月まで適用します。
        </p>
        <div className="field">
          <label htmlFor="set-budget">目標金額</label>
          <div className="amount-wrap">
            <span className="yen">¥</span>
            <input
              type="text"
              id="set-budget"
              inputMode="numeric"
              placeholder="80000"
              value={draft.amount}
              onChange={(e) => onChangeDraft({ amount: e.target.value, dirty: true })}
            />
          </div>
        </div>
        <fieldset className="field ratio-field">
          <legend>ふたりの負担比</legend>
          <div className="split-cols">
            <div>
              <label htmlFor="set-ratio-wataru">わたる</label>
              <input
                type="text"
                id="set-ratio-wataru"
                inputMode="numeric"
                value={draft.wataru}
                onChange={(e) => onChangeDraft({ wataru: e.target.value, dirty: true })}
              />
            </div>
            <div>
              <label htmlFor="set-ratio-yuna">ゆな</label>
              <input
                type="text"
                id="set-ratio-yuna"
                inputMode="numeric"
                value={draft.yuna}
                onChange={(e) => onChangeDraft({ yuna: e.target.value, dirty: true })}
              />
            </div>
          </div>
          <p className="split-note" id="set-ratio-preview" role="status">
            {ratioPreviewText}
          </p>
        </fieldset>
        <div className="field">
          <label>月末に余ったら</label>
          <div className="radio-cards">
            <button
              type="button"
              className={`radio-card${draft.mode === 'carry' ? ' active' : ''}`}
              data-mode="carry"
              aria-pressed={draft.mode === 'carry'}
              onClick={() => onChangeDraft({ mode: 'carry', dirty: true })}
            >
              <span>
                <b>翌月へ持ち越し</b>
                <span>翌月の予算に加えます。</span>
              </span>
            </button>
            <button
              type="button"
              className={`radio-card${draft.mode === 'save' ? ' active' : ''}`}
              data-mode="save"
              aria-pressed={draft.mode === 'save'}
              onClick={() => onChangeDraft({ mode: 'save', dirty: true })}
            >
              <span>
                <b>貯金する</b>
                <span>貯金に加え、翌月は目標金額から始めます。</span>
              </span>
            </button>
          </div>
        </div>
        <SoftGlassButton
          id="btn-save-settings"
          material="tinted"
          size="lg"
          disabled={savingBudget}
          className="glass-primary w-full"
          onClick={onSaveBudget}
        >
          予算を保存
        </SoftGlassButton>
        <p className={statusClass} id="settings-saved" role="status">
          {settingsStatus.text}
        </p>
        <BudgetCard viewMonth={viewMonth} expenses={expenses} budgetPolicies={budgetPolicies} now={effectiveNow} />
        <div className="mt-1.5">
          <div className="kv">
            <span className="k">集計の開始月</span>
            <span className="v" id="set-start">
              {startLabel}
            </span>
          </div>
          <div className="kv">
            <span className="k">これまでの貯金累計</span>
            <span className="v" id="set-savings">
              {totalSavings}
            </span>
          </div>
        </div>
      </div>

      <details className="card category-settings">
        <summary>ふたりのカテゴリ <span>追加・編集</span></summary>
        <CategoryManager categories={categories} onSaveCategory={onSaveCategory} />
      </details>

      <div className="card">
        <h2 className="app-h2">自分の画面設定</h2>
        <p className="sub">この端末のログインアカウントごとに保存します。</p>
        <div className="field">
          <label>表示モード</label>
          <GlassTabs
            aria-label="表示モード"
            size="md"
            value={preferences.theme}
            onValueChange={onChangeTheme}
            className="glass-tabs-full"
            options={[
              { value: 'auto', label: '端末に合わせる' },
              { value: 'light', label: 'ライト' },
              { value: 'dark', label: 'ダーク' },
            ]}
          />
        </div>

        <details
          className="palette-picker"
          id="palette-picker"
          open={paletteOpen}
          onToggle={(e) => onTogglePaletteOpen(e.currentTarget.open)}
        >
          <summary>
            <b id="palette-title">カラーテーマ</b>
            <span className="palette-current" data-palette={preferences.palette}>
              <span className="palette-swatches" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span id="palette-name">{PALETTES[preferences.palette]}</span>
            </span>
          </summary>
          <div className="palette-options" id="palette-options" role="radiogroup" aria-labelledby="palette-title">
            {PALETTE_IDS.map((id) => (
              <label key={id} className="palette-option" data-palette={id}>
                <span className="palette-swatches" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                {PALETTES[id]}
                <input
                  type="radio"
                  name="palette"
                  id={`palette-${id}`}
                  value={id}
                  checked={preferences.palette === id}
                  onChange={() => onChangePalette(id)}
                />
              </label>
            ))}
          </div>
        </details>

        <fieldset className="tab-preference">
          <legend>起動時に開くタブ</legend>
          <div className="static-options">
            {START_TAB_OPTIONS.map(({ value, label }) => (
              <label key={value}>
                <input
                  className="sr-only"
                  type="radio"
                  name="startTab"
                  value={value}
                  checked={preferences.startTab === value}
                  onChange={() => onChangeStartTab(value)}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <p className="small mb-2" id="pref-status" role="status">
          {prefStatus}
        </p>
        <button
          type="button"
          id="btn-reload-page"
          disabled={reloadDisabled}
          className="dialog-action dialog-action-quiet w-full"
          onClick={onReloadPage}
        >
          ページを再読み込み
        </button>
      </div>

      <div className="card">
        <h2 className="app-h2">分析用データ</h2>
        <p className="sub">ふたりの収支・予定・予算設定を全期間まとめて保存します。個人の記録は含みません。</p>
        <button
          type="button"
          id="export-json"
          disabled={!exportReady}
          className="dialog-action dialog-action-quiet w-full"
          onClick={onExportJson}
        >
          JSONをダウンロード
        </button>
        <p className="small mt-2" id="export-status" role="status">
          {exportStatus}
        </p>
      </div>

      <div className="card">
        <h2 className="app-h2">アカウントと同期</h2>
        <div className="kv">
          <span className="k">接続状態</span>
          <span className="v" id="set-conn">
            {mode === 'demo' ? 'デモモード（未接続）' : 'Firebaseに接続中'}
          </span>
        </div>
        <div className="kv">
          <span className="k">ログイン中</span>
          <span className="v" id="set-user">
            {mode === 'demo' ? 'デモ利用中' : user ? user.email || user.displayName || 'ログイン中' : '-'}
          </span>
        </div>
        <p className="sub mt-2.5">
          ふたりの家計簿と予定は共有されます。個人の記録と個人用カテゴリは、本人のアカウントだけで同期します。
        </p>
        <button type="button" id="btn-logout" className="dialog-action dialog-action-quiet w-full" onClick={onLogout}>
          {demoOnly ? 'デモを最初に戻す' : mode === 'demo' ? 'デモを終了' : 'ログアウト'}
        </button>
      </div>
    </section>
  )
}
