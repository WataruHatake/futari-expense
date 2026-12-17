import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { AnalysisPanel } from '@/components/AnalysisPanel'
import { BudgetCard } from '@/components/BudgetCard'
import { ExpenseDialog } from '@/components/ExpenseDialog'
import { ExpensesPanel } from '@/components/ExpensesPanel'
import {
  IconCalendar,
  IconChart,
  IconPlus,
  IconReceipt,
  IconSettings,
} from '@/components/Icons'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast'
import { PlanDialog } from '@/components/PlanDialog'
import { PlansPanel } from '@/components/PlansPanel'
import { SettingsPanel, type BudgetDraft } from '@/components/SettingsPanel'
import { MonthNavigation } from '@/components/MonthNavigation'
import { SoftGlassButton } from '@/components/SoftGlass'
import { LoadErrorScreen, LoadingScreen, LoginScreen, SetupScreen } from '@/components/StatusScreens'
import { createDemoBackend, errorMessage, normalizeExpenses, sortExpenses, sortPlans } from '@/lib/backend'
import { policyForMonth, readBudgetPolicies } from '@/lib/budget'
import { readCategories, type SaveCategory } from '@/lib/categories'
import { buildAnalysisExport } from '@/lib/export'
import { createRealFirebaseService, type FirebaseService } from '@/lib/firebase-service'
import {
  addMonths,
  currentMonthKey,
  dateLabel,
  monthKeyOf,
  monthLabel,
  parseWholeNumber,
  todayStr,
} from '@/lib/format'
import { validRatio } from '@/lib/money'
import {
  applyDocumentTheme,
  DEFAULT_PREFERENCES,
  readDisplayPreferences,
  resolveColorScheme,
  writeDisplayPreferences,
} from '@/lib/preferences'
import type {
  AppBackend,
  AppTab,
  AppUser,
  BudgetPolicy,
  DisplayPreferences,
  Expense,
  ExpenseWriteInput,
  PaletteId,
  Plan,
  PlanFilterId,
  PlanViewMode,
  PlanWriteInput,
  RawAppData,
  ThemeMode,
} from '@/lib/types'

export interface AppProps {
  service?: FirebaseService
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
  now?: () => Date
  onReload?: (href: string) => void
  onConfirm?: (message: string) => boolean
  getLocationHref?: () => string
  disableToaster?: boolean
}

type ScreenName = 'setup' | 'login' | 'loading' | 'load-error' | 'app'

type ActiveDialog =
  | { kind: 'expense'; sessionId: number; existing: Expense | null }
  | { kind: 'plan'; sessionId: number; existing: Plan | null; presetDate: string | null }
  | null

function defaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function getSystemDark(): boolean {
  try {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
  } catch {
    return false
  }
}

function makeCleanDraft(month: string, policies: readonly BudgetPolicy[]): BudgetDraft {
  const policy = policyForMonth(policies, month)
  return {
    month,
    amount: policy.month ? String(policy.budget) : '',
    mode: policy.leftoverMode,
    wataru: String(policy.ratio.wataru),
    yuna: String(policy.ratio.yuna),
    dirty: false,
  }
}

export function App({
  service: injectedService,
  storage: injectedStorage,
  now: injectedNow,
  onReload,
  onConfirm,
  getLocationHref,
  disableToaster = false,
}: AppProps = {}) {
  const serviceRef = useRef<FirebaseService | null>(null)
  if (!serviceRef.current) {
    serviceRef.current = injectedService ?? createRealFirebaseService()
  }
  const service = serviceRef.current

  const storageRef = useRef(injectedStorage !== undefined ? injectedStorage : defaultStorage())
  storageRef.current = injectedStorage !== undefined ? injectedStorage : defaultStorage()

  const nowFn = useCallback(() => (injectedNow ? injectedNow() : new Date()), [injectedNow])

  const [screen, setScreen] = useState<ScreenName>('loading')
  const [mode, setMode] = useState<'demo' | 'firebase' | null>(null)
  const [user, setUser] = useState<AppUser | null>(null)
  const [categories, setCategories] = useState(() => readCategories(undefined))
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [plans, setPlans] = useState<Plan[]>([])
  const [budgetPolicies, setBudgetPolicies] = useState<BudgetPolicy[]>([])
  const [dataReady, setDataReady] = useState(false)

  const [viewMonth, setViewMonth] = useState(() => currentMonthKey(nowFn()))
  const [tab, setTab] = useState<AppTab>('expenses')
  const [planFilter, setPlanFilter] = useState<PlanFilterId>('all')
  const [planView, setPlanView] = useState<PlanViewMode>('calendar')
  const [calDayState, setCalDayState] = useState<string | null>(null)

  const [preferences, setPreferences] = useState<DisplayPreferences>(DEFAULT_PREFERENCES)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [prefStatus, setPrefStatus] = useState('')
  const [systemDark, setSystemDark] = useState(getSystemDark)

  const [loginError, setLoginError] = useState('')
  const [loadError, setLoadError] = useState({ title: 'データを読み込めませんでした', message: '' })
  const [syncError, setSyncError] = useState<{ message: string; canRetry: boolean } | null>(null)
  const [exportStatus, setExportStatus] = useState('')

  const [budgetDraft, setBudgetDraft] = useState<BudgetDraft>(() => makeCleanDraft(currentMonthKey(nowFn()), []))
  const [savingBudget, setSavingBudget] = useState(false)
  const [settingsStatus, setSettingsStatus] = useState<{ text: string; kind: '' | 'pending' | 'error' | 'saved' }>({
    text: '',
    kind: '',
  })

  const [dialog, setDialog] = useState<ActiveDialog>(null)
  const [dialogBusy, setDialogBusy] = useState(false)
  const [dialogStatus, setDialogStatus] = useState<{ text: string; kind: '' | 'pending' | 'error' }>({
    text: '',
    kind: '',
  })
  const [pendingWriteCount, setPendingWriteCount] = useState(0)

  // Refs for race-safe async write & auth lifecycle coordination
  const backendRef = useRef<AppBackend | null>(null)
  const unsubBackendRef = useRef<(() => void) | null>(null)
  const accountGenRef = useRef(0)
  const listenGenRef = useRef(0)
  const requireServerReadRef = useRef(false)
  const lastUidRef = useRef<string | null>(null)
  const dataReadyRef = useRef(false)
  const modeRef = useRef<'demo' | 'firebase' | null>(null)
  const prefsRef = useRef<DisplayPreferences>(DEFAULT_PREFERENCES)
  const prefUidRef = useRef<string | null>(null)
  const dialogSessionSeqRef = useRef(1)
  const activeDialogSessionRef = useRef<number | null>(null)
  const budgetDraftRef = useRef(budgetDraft)
  budgetDraftRef.current = budgetDraft

  const notifyToast = useCallback(
    (kind: 'success' | 'error', message: string) => {
      if (disableToaster) return
      try {
        if (kind === 'success') toast.success(message)
        else toast.error(message)
      } catch {
        /* ignore in minimal test envs */
      }
    },
    [disableToaster],
  )

  // Keep document theme attributes & Tailwind dark class synced BEFORE child effects (e.g. GlassLens) measure colors
  const { theme, palette } = preferences
  useLayoutEffect(() => {
    applyDocumentTheme({ theme, palette }, systemDark)
  }, [theme, palette, systemDark])

  useLayoutEffect(() => {
    if (window.scrollY) window.scrollTo(0, 0)
  }, [tab])

  // Watch OS color scheme changes
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mq) return
    const onChange = () => setSystemDark(mq.matches)
    if (mq.addEventListener) mq.addEventListener('change', onChange)
    else if (mq.addListener) mq.addListener(onChange)
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange)
      else if (mq.removeListener) mq.removeListener(onChange)
    }
  }, [])

  // Sync budget draft when viewMonth or budgetPolicies change (unless dirty!)
  useEffect(() => {
    setBudgetDraft((prev) => {
      if (prev.month !== viewMonth) {
        setSettingsStatus({ text: '', kind: '' })
        return makeCleanDraft(viewMonth, budgetPolicies)
      }
      if (prev.dirty) return prev
      return makeCleanDraft(viewMonth, budgetPolicies)
    })
  }, [viewMonth, budgetPolicies])

  const loadPrefsForUser = useCallback((uid: string | null) => {
    prefUidRef.current = uid
    const loaded = readDisplayPreferences(uid, storageRef.current)
    prefsRef.current = loaded
    setPreferences(loaded)
    setPaletteOpen(false)
    setPrefStatus('')
    applyDocumentTheme(loaded, getSystemDark())
  }, [])

  const teardownListeners = useCallback(() => {
    listenGenRef.current += 1
    if (unsubBackendRef.current) {
      try {
        unsubBackendRef.current()
      } catch {
        /* ignore */
      }
      unsubBackendRef.current = null
    }
  }, [])

  const clearWriteUI = useCallback(() => {
    accountGenRef.current += 1
    activeDialogSessionRef.current = null
    setDialog(null)
    setDialogBusy(false)
    setDialogStatus({ text: '', kind: '' })
    setSavingBudget(false)
    setCategories(readCategories(undefined))
    setPendingWriteCount(0)
    setSettingsStatus({ text: '', kind: '' })
    setExportStatus('')
  }, [])

  const applyIncomingData = useCallback(
    (data: RawAppData) => {
      const normalized = sortExpenses(normalizeExpenses(data.expenses))
      const sortedPlans = sortPlans(data.plans || [])
      const policies = readBudgetPolicies(data.settings || {}, normalized, currentMonthKey(nowFn()))
      setCategories(readCategories(data.settings?.expenseCategories))
      setExpenses(normalized)
      setPlans(sortedPlans)
      setBudgetPolicies(policies)
      if (!dataReadyRef.current) {
        setTab(prefsRef.current.startTab)
      }
      dataReadyRef.current = true
      setDataReady(true)
      setScreen('app')
    },
    [nowFn],
  )

  const startFirebaseListeners = useCallback(() => {
    teardownListeners()
    const currentBackend = backendRef.current
    if (!currentBackend || modeRef.current !== 'firebase') return
    const gen = listenGenRef.current
    setSyncError(null)
    if (requireServerReadRef.current) {
      setLoadError({
        title: 'アクセス権限を確認しています',
        message: 'インターネットに接続すると、共有データを読み込みます。',
      })
      setScreen('load-error')
    } else if (!dataReadyRef.current) {
      setScreen('loading')
    }

    unsubBackendRef.current = currentBackend.start(
      (data) => {
        if (gen !== listenGenRef.current) return
        applyIncomingData(data)
      },
      (err, accessLost) => {
        if (gen !== listenGenRef.current) return
        const message = errorMessage(err, 'データの読み込みに失敗しました。')
        if (accessLost) {
          teardownListeners()
          requireServerReadRef.current = true
          backendRef.current = service.createBackend({
            requireServerRead: () => requireServerReadRef.current,
            onServerReadConfirmed: () => {
              requireServerReadRef.current = false
            },
          })
          clearWriteUI()
          dataReadyRef.current = false
          setDataReady(false)
          setExpenses([])
          setPlans([])
          setBudgetPolicies([])
        }
        if (!dataReadyRef.current) {
          setLoadError({ title: 'データを読み込めませんでした', message })
          setScreen('load-error')
          return
        }
        setSyncError({ message, canRetry: true })
      },
    )
  }, [applyIncomingData, clearWriteUI, service, teardownListeners])

  // App startup & Firebase auth listener
  useEffect(() => {
    if (!service.isConfigured()) {
      setScreen('setup')
      return
    }
    const initResult = service.init()
    if (!initResult.ok) {
      setLoginError(initResult.message)
      setScreen('login')
      return
    }
    setScreen('loading')
    const unsubAuth = service.onAuthStateChanged((nextUser) => {
      clearWriteUI()
      loadPrefsForUser(nextUser?.uid ?? null)
      if (!nextUser) {
        teardownListeners()
        backendRef.current = null
        modeRef.current = null
        dataReadyRef.current = false
        setUser(null)
        setMode(null)
        setDataReady(false)
        setExpenses([])
        setPlans([])
        setBudgetPolicies([])
        setSyncError(null)
        setScreen('login')
        return
      }
      // Firestore can replay data from its in-memory cache when another account signs in.
      if (lastUidRef.current && lastUidRef.current !== nextUser.uid) {
        requireServerReadRef.current = true
      }
      lastUidRef.current = nextUser.uid
      modeRef.current = 'firebase'
      dataReadyRef.current = false
      setUser(nextUser)
      setMode('firebase')
      setDataReady(false)
      setBudgetDraft(makeCleanDraft(viewMonth, []))
      backendRef.current = service.createBackend({
        requireServerRead: () => requireServerReadRef.current,
        onServerReadConfirmed: () => {
          requireServerReadRef.current = false
        },
      })
      startFirebaseListeners()
    })

    return () => {
      unsubAuth()
      teardownListeners()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service])

  const startDemo = useCallback(() => {
    teardownListeners()
    clearWriteUI()
    loadPrefsForUser(null)
    setSyncError(null)
    modeRef.current = 'demo'
    dataReadyRef.current = false
    setMode('demo')
    setUser(null)
    setDataReady(false)
    const demoBackend = createDemoBackend(nowFn())
    backendRef.current = demoBackend
    const gen = listenGenRef.current
    unsubBackendRef.current = demoBackend.start((data) => {
      if (gen !== listenGenRef.current) return
      const policies = readBudgetPolicies(data.settings || {}, normalizeExpenses(data.expenses), currentMonthKey(nowFn()))
      if (!dataReadyRef.current) setBudgetDraft(makeCleanDraft(viewMonth, policies))
      applyIncomingData(data)
    })
  }, [applyIncomingData, clearWriteUI, loadPrefsForUser, nowFn, teardownListeners, viewMonth])

  const exitDemo = useCallback(() => {
    teardownListeners()
    clearWriteUI()
    loadPrefsForUser(null)
    backendRef.current = null
    modeRef.current = null
    dataReadyRef.current = false
    setMode(null)
    setUser(null)
    setDataReady(false)
    setScreen(service.isConfigured() ? 'login' : 'setup')
  }, [clearWriteUI, loadPrefsForUser, service, teardownListeners])

  const handleLogin = useCallback(async () => {
    setLoginError('')
    try {
      await service.signInWithGoogle()
    } catch (err) {
      const msg = (err as { message?: string } | null)?.message
      setLoginError(`ログインできませんでした。${msg ? `（${msg}）` : ''}`)
    }
  }, [service])

  const handleSwitchAccount = useCallback(async () => {
    try {
      await service.signOut()
    } catch (err) {
      setLoadError((prev) => ({ ...prev, message: errorMessage(err, 'ログアウトできませんでした。') }))
    }
  }, [service])

  const handleLogout = useCallback(() => {
    if (mode === 'demo') {
      exitDemo()
      return
    }
    service.signOut().catch(() => {})
  }, [exitDemo, mode, service])

  // Preferences updates
  const updatePreferences = useCallback((patch: Partial<DisplayPreferences>) => {
    const next: DisplayPreferences = { ...prefsRef.current, ...patch }
    prefsRef.current = next
    setPreferences(next)
    const msg = writeDisplayPreferences(prefUidRef.current, next, storageRef.current)
    setPrefStatus(msg)
  }, [])

  // Effective selected day in calendar
  const effectiveNow = nowFn()
  const curMonth = currentMonthKey(effectiveNow)
  const effectiveCalDay = useMemo(() => {
    if (calDayState && monthKeyOf(calDayState) === viewMonth) return calDayState
    return viewMonth === curMonth ? todayStr(effectiveNow) : `${viewMonth}-01`
  }, [calDayState, curMonth, effectiveNow, viewMonth])

  const moveMonth = useCallback((step: number) => {
    setViewMonth((m) => addMonths(m, step))
  }, [])

  const handleSelectDay = useCallback(
    (date: string) => {
      setCalDayState(date)
      const targetMonth = monthKeyOf(date)
      if (targetMonth !== viewMonth) setViewMonth(targetMonth)
    },
    [viewMonth],
  )

  // Dialog open/close helpers
  const openExpenseDialog = useCallback((existing: Expense | null) => {
    const sessionId = dialogSessionSeqRef.current++
    activeDialogSessionRef.current = sessionId
    setDialog({ kind: 'expense', sessionId, existing })
    setDialogBusy(false)
    setDialogStatus({ text: '', kind: '' })
  }, [])

  const openPlanDialog = useCallback((existing: Plan | null, presetDate: string | null = null) => {
    const sessionId = dialogSessionSeqRef.current++
    activeDialogSessionRef.current = sessionId
    setDialog({ kind: 'plan', sessionId, existing, presetDate })
    setDialogBusy(false)
    setDialogStatus({ text: '', kind: '' })
  }, [])

  const closeDialog = useCallback(() => {
    activeDialogSessionRef.current = null
    setDialog(null)
    setDialogBusy(false)
    setDialogStatus({ text: '', kind: '' })
  }, [])

  // Async write runner for dialogs (supports close-while-pending & account-switch isolation)
  const runDialogWrite = useCallback(
    async (
      sessionId: number,
      operation: () => Promise<unknown> | void,
      options: {
        pendingText?: string
        isDelete?: boolean
        successToast: string
        onSuccess?: () => void
      },
    ) => {
      const ownerAccount = accountGenRef.current
      const ownerBackend = backendRef.current
      if (!ownerBackend) return

      setPendingWriteCount((c) => c + 1)
      if (activeDialogSessionRef.current === sessionId) {
        setDialogBusy(true)
        setDialogStatus({ text: options.pendingText || '保存中…', kind: 'pending' })
      }

      try {
        await operation()
      } catch (err) {
        if (accountGenRef.current !== ownerAccount || backendRef.current !== ownerBackend) return
        const msg = errorMessage(err, options.isDelete ? '削除できませんでした。' : '保存できませんでした。')
        if (activeDialogSessionRef.current === sessionId) {
          setDialogStatus({ text: msg, kind: 'error' })
        } else {
          setSyncError({ message: msg, canRetry: false })
        }
        notifyToast('error', msg)
        return
      } finally {
        if (accountGenRef.current === ownerAccount) {
          setPendingWriteCount((c) => Math.max(0, c - 1))
          if (activeDialogSessionRef.current === sessionId) {
            setDialogBusy(false)
          }
        }
      }

      if (accountGenRef.current !== ownerAccount || backendRef.current !== ownerBackend) return
      notifyToast('success', options.successToast)
      if (activeDialogSessionRef.current === sessionId) {
        activeDialogSessionRef.current = null
        setDialog(null)
        setDialogStatus({ text: '', kind: '' })
        options.onSuccess?.()
      }
    },
    [notifyToast],
  )

  const handleSaveExpense = useCallback(
    (data: ExpenseWriteInput, existingId: string | null) => {
      if (!dialog || dialog.kind !== 'expense') return
      const sessionId = dialog.sessionId
      const b = backendRef.current
      if (!b) return
      void runDialogWrite(
        sessionId,
        () => (existingId ? b.updateExpense(existingId, data) : b.addExpense(data)),
        {
          successToast: existingId ? '支出を更新しました' : '支出を記録しました',
          onSuccess: () => {
            setViewMonth(monthKeyOf(data.date))
          },
        },
      )
    },
    [dialog, runDialogWrite],
  )

  const handleDeleteExpense = useCallback(
    (existingId: string) => {
      if (!dialog || dialog.kind !== 'expense') return
      const sessionId = dialog.sessionId
      const b = backendRef.current
      if (!b) return
      void runDialogWrite(sessionId, () => b.deleteExpense(existingId), {
        pendingText: '削除中…',
        isDelete: true,
        successToast: '支出を削除しました',
      })
    },
    [dialog, runDialogWrite],
  )

  const handleSavePlan = useCallback(
    (data: PlanWriteInput, existingId: string | null) => {
      if (!dialog || dialog.kind !== 'plan') return
      const sessionId = dialog.sessionId
      const b = backendRef.current
      if (!b) return
      void runDialogWrite(
        sessionId,
        () => (existingId ? b.updatePlan(existingId, data) : b.addPlan(data)),
        {
          successToast: existingId ? '予定を更新しました' : '予定を追加しました',
        },
      )
    },
    [dialog, runDialogWrite],
  )

  const handleDeletePlan = useCallback(
    (existingId: string) => {
      if (!dialog || dialog.kind !== 'plan') return
      const sessionId = dialog.sessionId
      const b = backendRef.current
      if (!b) return
      void runDialogWrite(sessionId, () => b.deletePlan(existingId), {
        pendingText: '削除中…',
        isDelete: true,
        successToast: '予定を削除しました',
      })
    },
    [dialog, runDialogWrite],
  )

  const handleSaveCategory: SaveCategory = async (id, change) => {
    const owner = accountGenRef.current
    const backend = backendRef.current
    if (!backend) throw new Error('共有データを読み込めません。')
    setPendingWriteCount(count => count + 1)
    try {
      await backend.saveCategory(id, change)
    } catch (err) {
      const message = errorMessage(err, 'カテゴリを保存できませんでした。')
      if (owner === accountGenRef.current && backendRef.current === backend) notifyToast('error', message)
      throw new Error(message)
    } finally {
      if (owner === accountGenRef.current) setPendingWriteCount(count => Math.max(0, count - 1))
    }
  }

  // Budget settings save
  const handleSaveBudget = useCallback(async () => {
    if (savingBudget) return
    const draft = budgetDraftRef.current
    const budget = parseWholeNumber(draft.amount, 0)
    if (budget == null) {
      setSettingsStatus({ text: '目標金額は0円以上の整数で入力してください。', kind: 'error' })
      return
    }
    const ratio = {
      wataru: parseWholeNumber(draft.wataru, 0),
      yuna: parseWholeNumber(draft.yuna, 0),
    }
    if (!validRatio(ratio)) {
      setSettingsStatus({ text: '負担比を確認してください。', kind: 'error' })
      return
    }

    const b = backendRef.current
    if (!b) return
    const ownerAccount = accountGenRef.current
    const snapshotMonth = draft.month
    const snapshotAmount = draft.amount
    const snapshotMode = draft.mode
    const snapshotWataru = draft.wataru
    const snapshotYuna = draft.yuna

    setBudgetDraft((prev) => ({ ...prev, dirty: true }))
    setSavingBudget(true)
    setPendingWriteCount((c) => c + 1)
    setSettingsStatus({ text: '保存中…', kind: 'pending' })

    try {
      await b.saveSettings(snapshotMonth, { budget, leftoverMode: snapshotMode, ratio })
    } catch (err) {
      if (accountGenRef.current !== ownerAccount) return
      const msg = errorMessage(err, '保存できませんでした。')
      setSettingsStatus({ text: msg, kind: 'error' })
      notifyToast('error', msg)
      return
    } finally {
      if (accountGenRef.current === ownerAccount) {
        setSavingBudget(false)
        setPendingWriteCount((c) => Math.max(0, c - 1))
      }
    }

    if (accountGenRef.current !== ownerAccount) return
    const latest = budgetDraftRef.current
    if (
      latest.month === snapshotMonth &&
      latest.amount === snapshotAmount &&
      latest.mode === snapshotMode &&
      latest.wataru === snapshotWataru &&
      latest.yuna === snapshotYuna
    ) {
      setBudgetDraft((prev) => ({ ...prev, dirty: false }))
      const doneMsg = `${monthLabel(snapshotMonth)}からの予算を保存しました。`
      setSettingsStatus({ text: doneMsg, kind: 'saved' })
      notifyToast('success', doneMsg)
    }
  }, [notifyToast, savingBudget])

  // Reload page (with cache-busting query param for PWA home screen)
  const handleReloadPage = useCallback(() => {
    if (pendingWriteCount > 0) return
    let warning = ''
    if (mode === 'demo') warning = '再読み込みするとデモで入力した内容は消えます。'
    else if (budgetDraftRef.current.dirty) warning = '再読み込みすると未保存の予算設定は失われます。'
    const confirmFn = onConfirm ?? ((msg: string) => window.confirm(msg))
    if (warning && !confirmFn(`${warning}再読み込みしますか？`)) return

    const href = getLocationHref ? getLocationHref() : window.location.href
    const url = new URL(href)
    url.searchParams.set('_reload', String(Date.now()))
    if (onReload) onReload(url.href)
    else window.location.replace(url.href)
  }, [getLocationHref, mode, onConfirm, onReload, pendingWriteCount])

  // Export readiness & download
  const currentAuthUser = service.currentUser()
  const exportReady =
    dataReady &&
    pendingWriteCount === 0 &&
    (mode === 'demo' || (mode === 'firebase' && !!currentAuthUser && !!user && currentAuthUser.uid === user.uid))

  const displayedExportStatus = !exportReady ? '読み込み・保存が完了するとダウンロードできます。' : exportStatus

  const handleExportJson = useCallback(() => {
    if (!exportReady) return
    let url: string | undefined
    let link: HTMLAnchorElement | undefined
    try {
      const data = buildAnalysisExport({ mode, expenses, categories, plans, budgetPolicies, now: nowFn() })
      const file = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' })
      url = URL.createObjectURL(file)
      link = document.createElement('a')
      link.href = url
      link.download = `futari-expense-${data.source === 'demo' ? 'demo-' : ''}${todayStr(nowFn())}.json`
      document.body.appendChild(link)
      link.click()
      setExportStatus('ダウンロードを開始しました。')
      notifyToast('success', '分析用JSONをダウンロードしました')
    } catch {
      setExportStatus('ファイルを作成できませんでした。もう一度お試しください。')
    } finally {
      if (link) link.remove()
      if (url) {
        const toRevoke = url
        setTimeout(() => URL.revokeObjectURL(toRevoke), 60000)
      }
    }
  }, [budgetPolicies, categories, expenses, exportReady, mode, notifyToast, nowFn, plans])

  const fabLabel =
    tab === 'plans'
      ? planView === 'calendar' && effectiveCalDay
        ? `${dateLabel(effectiveCalDay)}に予定を追加`
        : '予定を追加'
      : '支出を追加'

  return (
    <>
      {!disableToaster && (
        <GlassToaster
          title="通知"
          labels={{ less: '折りたたむ', clear: 'すべて消す' }}
          gather={false}
          aria-label="通知"
        />
      )}

      {screen === 'setup' && <SetupScreen onStartDemo={startDemo} />}
      {screen === 'login' && <LoginScreen error={loginError} onLogin={handleLogin} onStartDemo={startDemo} />}
      {screen === 'loading' && <LoadingScreen />}
      {screen === 'load-error' && (
        <LoadErrorScreen
          title={loadError.title}
          message={loadError.message}
          onRetry={startFirebaseListeners}
          onSwitchAccount={handleSwitchAccount}
        />
      )}

      {screen === 'app' && (
        <main id="screen-app" className="screen">
          {mode === 'demo' && (
            <div className="demo-banner" id="demo-banner">
              <span>デモ表示（保存されません）</span>
              <span className="spacer" />
              <button type="button" id="btn-exit-demo" className="demo-exit-btn" onClick={exitDemo}>
                終了
              </button>
            </div>
          )}

          {syncError && (
            <div className="sync-error" id="sync-error">
              <span id="sync-message" role="alert">
                {syncError.message}
              </span>
              {syncError.canRetry && (
                <SoftGlassButton id="btn-retry-sync" size="sm" onClick={startFirebaseListeners}>
                  もう一度読み込む
                </SoftGlassButton>
              )}
            </div>
          )}

          <header className="monthbar page-header">
            <MonthNavigation month={viewMonth} onMove={moveMonth} />
            <SoftGlassButton id="this-month" pull={false} onClick={() => setViewMonth(currentMonthKey(nowFn()))}>
              今月
            </SoftGlassButton>
          </header>

          {tab === 'expenses' && (
            <>
              <BudgetCard
                viewMonth={viewMonth}
                expenses={expenses}
                budgetPolicies={budgetPolicies}
                now={effectiveNow}
                onGotoSettings={() => setTab('settings')}
              />
              <ExpensesPanel viewMonth={viewMonth} categories={categories} expenses={expenses} onSelectExpense={openExpenseDialog} />
            </>
          )}

          {tab === 'plans' && (
            <PlansPanel
              viewMonth={viewMonth}
              plans={plans}
              planFilter={planFilter}
              planView={planView}
              calDay={effectiveCalDay}
              now={effectiveNow}
              onChangeFilter={setPlanFilter}
              onChangeView={setPlanView}
              onSelectDay={handleSelectDay}
              onMoveMonth={moveMonth}
              onSelectPlan={(plan) => openPlanDialog(plan)}
            />
          )}

          {tab === 'analysis' && (
            <AnalysisPanel
              viewMonth={viewMonth}
              categories={categories}
              expenses={expenses}
              budgetPolicies={budgetPolicies}
              preferences={preferences}
              onChangeTrend={updatePreferences}
            />
          )}

          {tab === 'settings' && (
            <SettingsPanel
              categories={categories}
              onSaveCategory={handleSaveCategory}
              viewMonth={viewMonth}
              mode={mode}
              user={user}
              expenses={expenses}
              budgetPolicies={budgetPolicies}
              draft={budgetDraft}
              savingBudget={savingBudget}
              settingsStatus={settingsStatus}
              preferences={preferences}
              paletteOpen={paletteOpen}
              prefStatus={prefStatus}
              exportReady={exportReady}
              exportStatus={displayedExportStatus}
              reloadDisabled={pendingWriteCount > 0}
              now={effectiveNow}
              onChangeDraft={(patch) => {
                setBudgetDraft((prev) => ({ ...prev, ...patch }))
                setSettingsStatus({ text: '', kind: '' })
              }}
              onSaveBudget={handleSaveBudget}
              onChangeTheme={(theme: ThemeMode) => updatePreferences({ theme })}
              onChangePalette={(palette: PaletteId) => updatePreferences({ palette })}
              onTogglePaletteOpen={setPaletteOpen}
              onChangeStartTab={(startTab: AppTab) => updatePreferences({ startTab })}
              onReloadPage={handleReloadPage}
              onExportJson={handleExportJson}
              onLogout={handleLogout}
            />
          )}

          <div className="glass-dock-shell">
            <div className="glass-dock-inner">
              <nav className="min-w-0 flex-1" aria-label="表示切り替え">
                <GlassTabs
                  key={`${preferences.palette}-${resolveColorScheme(preferences.theme, systemDark)}`}
                  aria-label="表示切り替え"
                  size="lg"
                  value={tab}
                  onValueChange={setTab}
                  highlightClassName="dock-selection"
                  className="glass-dock-tabs"
                  options={[
                    { value: 'expenses', label: '支出', icon: <IconReceipt /> },
                    { value: 'plans', label: '予定', icon: <IconCalendar /> },
                    { value: 'analysis', label: '分析', icon: <IconChart /> },
                    { value: 'settings', label: '設定', icon: <IconSettings /> },
                  ]}
                />
              </nav>

              {(tab === 'expenses' || tab === 'plans') && (
                <SoftGlassButton
                  id="fab"
                  material="tinted"
                  size="lg"
                  aria-label={fabLabel}
                  icon={<IconPlus />}
                  className="glass-primary size-14 shrink-0 rounded-full !px-0"
                  onClick={() => {
                    if (tab === 'plans') openPlanDialog(null, planView === 'calendar' ? effectiveCalDay : null)
                    else openExpenseDialog(null)
                  }}
                />
              )}
            </div>
          </div>
        </main>
      )}

      {dialog?.kind === 'expense' && (
        <ExpenseDialog
          categories={categories}
          onSaveCategory={handleSaveCategory}
          key={dialog.sessionId}
          open={true}
          existing={dialog.existing}
          viewMonth={viewMonth}
          now={effectiveNow}
          busy={dialogBusy}
          status={dialogStatus}
          onClose={closeDialog}
          onSubmit={handleSaveExpense}
          onDelete={handleDeleteExpense}
          onValidationError={(text) => setDialogStatus({ text, kind: 'error' })}
        />
      )}

      {dialog?.kind === 'plan' && (
        <PlanDialog
          key={dialog.sessionId}
          open={true}
          existing={dialog.existing}
          presetDate={dialog.presetDate}
          viewMonth={viewMonth}
          planFilter={planFilter}
          now={effectiveNow}
          busy={dialogBusy}
          status={dialogStatus}
          onClose={closeDialog}
          onSubmit={handleSavePlan}
          onDelete={handleDeletePlan}
          onValidationError={(text) => setDialogStatus({ text, kind: 'error' })}
        />
      )}
    </>
  )
}

export default App
