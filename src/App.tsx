import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { AnalysisPanel, type AnalysisView } from '@/components/AnalysisPanel'
import { BudgetCard } from '@/components/BudgetCard'
import { DayRecordPicker } from '@/components/DayRecordPicker'
import { ExpenseDialog } from '@/components/ExpenseDialog'
import { EntryRow, ExpensesPanel } from '@/components/ExpensesPanel'
import {
  IconCalendar,
  IconChart,
  IconPlus,
  IconReceipt,
  IconSettings,
} from '@/components/Icons'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast'
import { JointAccountDialog } from '@/components/JointAccountDialog'
import type { AccountEditor } from '@/components/JointAccountPanel'
import { CalendarTools, defaultCalendarDisplay } from '@/components/LedgerCalendar'
import { CashflowSummary, LedgerSwitch, PersonalSetup, PersonalSummary, usePersonalLedger } from '@/components/LedgerScope'
import { PlanDialog } from '@/components/PlanDialog'
import { PlanRow, PlansPanel } from '@/components/PlansPanel'
import { RecurringDialog } from '@/components/Recurring'
import { SettingsPanel, type BudgetDraft } from '@/components/SettingsPanel'
import { MonthNavigation } from '@/components/MonthNavigation'
import { SoftGlassButton } from '@/components/SoftGlass'
import { LoadErrorScreen, LoadingScreen, LoginScreen, SetupScreen } from '@/components/StatusScreens'
import { createDemoBackend, errorMessage, sortPlans } from '@/lib/backend'
import { policyForMonth, readBudgetPolicies } from '@/lib/budget'
import { readCategories, type SaveCategory } from '@/lib/categories'
import type { ExpenseFilters } from '@/lib/expense-search'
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
  uid,
} from '@/lib/format'
import { normalizeExpenses, sortExpenses, personalDisplayCategories, personalInput, personalLedger, type LedgerItem } from '@/lib/ledger'
import { validRatio } from '@/lib/money'
import { createNoticeLinks } from '@/lib/notice-links'
import { plansOn } from '@/lib/plans'
import { firstDue, recurringEntries, type RecurringChange, type Schedule, type Upcoming } from '@/lib/recurring'
import type { SavingsRange } from '@/lib/savings-window'
import {
  applyDocumentTheme,
  DEFAULT_PREFERENCES,
  readDisplayPreferences,
  readLaunchTheme,
  rememberLaunchTheme,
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
  LedgerScope,
  PaletteId,
  PersonalInput,
  PersonId,
  Plan,
  PlanFilterId,
  PlanViewMode,
  PlanWriteInput,
  RawAppData,
  SettingsDoc,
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
  demoOnly?: boolean
}

type ScreenName = 'setup' | 'login' | 'loading' | 'load-error' | 'app'

const initialAnalysisViews: Record<LedgerScope, AnalysisView> = { shared: 'expense', personal: 'expense' }

type EntryDialog = {
  kind: 'expense'; sessionId: number; existing: Expense | null; scope: LedgerScope; destination: LedgerScope; presetDate?: string
  fromRecurring?: boolean; series?: Upcoming; newRuleId: string
}
type ActiveDialog =
  | EntryDialog
  | { kind: 'pickDay'; sessionId: number; date: string; target: LedgerScope | 'plans' }
  | { kind: 'account'; sessionId: number; scope: 'shared'; editor: AccountEditor }
  | { kind: 'recurring'; sessionId: number; scope: LedgerScope }
  | { kind: 'plan'; sessionId: number; existing: Plan | null; presetDate: string | null }
  | null

function writeRecurring(backend: AppBackend, dialog: EntryDialog, today: string, data: ExpenseWriteInput | null, schedule?: Schedule) {
  function change<T extends PersonalInput | ExpenseWriteInput>(entry: T | null): RecurringChange<T> {
    const occurrence = dialog.existing?.occurrence
    if (occurrence) return { type: 'once', occurrence, entry }
    const next = entry && schedule ? {
      id: dialog.newRuleId,
      rule: { ...schedule, entry, ts: Date.now(), revision: 1 },
    } : null
    if (dialog.series) return {
      type: 'future', id: dialog.series.id, revision: dialog.series.rule.revision, through: today, replacement: next,
    }
    if (!next) throw new Error('繰り返しを確認してください。')
    return { type: 'start', ...next }
  }
  return dialog.destination === 'personal'
    ? backend.personal.changeRecurring(change(data && personalInput(data)))
    : backend.changeRecurring(change(data))
}

// Recompute due entries after a night in the background or an open tab crossing midnight.
function useLedgerDate(now: () => Date) {
  const [day, setDay] = useState(() => todayStr(now()))
  useEffect(() => {
    let timer: number
    const refresh = () => {
      const current = now()
      setDay(todayStr(current))
      const tomorrow = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1)
      window.clearTimeout(timer)
      timer = window.setTimeout(refresh, tomorrow.getTime() - current.getTime() + 100)
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [now])
  return day
}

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
  demoOnly = false,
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
  const today = useLedgerDate(nowFn)
  const [settings, setSettings] = useState<SettingsDoc>({})
  const categories = useMemo(() => readCategories(settings.expenseCategories), [settings])
  const [recorded, setRecorded] = useState<Expense[]>([])
  const expenses = useMemo(() => sortExpenses([...recorded, ...recurringEntries(settings.recurring, today)]),
    [recorded, settings.recurring, today])
  const [plans, setPlans] = useState<Plan[]>([])
  const budgetPolicies = useMemo(() => readBudgetPolicies(settings, expenses, monthKeyOf(today)), [settings, expenses, today])
  const [dataReady, setDataReady] = useState(false)

  const [viewMonth, setViewMonth] = useState(() => currentMonthKey(nowFn()))
  const [tab, setTab] = useState<AppTab>('expenses')
  const [scope, setScope] = useState<LedgerScope>('shared')
  const [choosingMember, setChoosingMember] = useState(false)
  const [calendar, setCalendar] = useState(false)
  const [ledgerDay, setLedgerDay] = useState('')
  const [calendarDisplay, setCalendarDisplay] = useState(defaultCalendarDisplay)
  const [expenseFilters, setExpenseFilters] = useState<ExpenseFilters | null>(null)
  const [analysisViews, setAnalysisViews] = useState(initialAnalysisViews)
  const [savingsRanges, setSavingsRanges] = useState<Partial<Record<LedgerScope, SavingsRange>>>({})
  const searchingExpenses = expenseFilters !== null
  const [planFilter, setPlanFilter] = useState<PlanFilterId>('all')
  const [planView, setPlanView] = useState<PlanViewMode>('calendar')
  const [calDayState, setCalDayState] = useState<string | null>(null)

  const [preferences, setPreferences] = useState<DisplayPreferences>(() => ({
    ...DEFAULT_PREFERENCES,
    theme: readLaunchTheme(storageRef.current),
  }))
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
  const noticeLinks = useRef<ReturnType<typeof createNoticeLinks> | null>(null)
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

  const ledgerTab = tab === 'expenses' || tab === 'analysis'
  const personal = ledgerTab && scope === 'personal'
  const needPersonal = personal || (dialog?.kind === 'expense' && dialog.destination === 'personal')
  const personalBackend = needPersonal && screen === 'app' ? backendRef.current?.personal ?? null : null
  const privateState = usePersonalLedger(personalBackend)
  const privateData = privateState.data
  const member = privateData?.profile.member
  const privateReady = !!privateData && (member === 'wataru' || member === 'yuna') && !choosingMember
  const ledgerReady = !personal || privateReady
  const showingCalendar = ledgerReady && tab === 'expenses' && calendar && !searchingExpenses
  const showingAnalysis = ledgerReady && tab === 'analysis' && !searchingExpenses
  const fixedLedger = showingAnalysis || (ledgerReady && searchingExpenses) ||
    (showingCalendar && calendarDisplay.pinned && !calendarDisplay.expanded)
  const ledgerEntries = useMemo<LedgerItem[]>(() => {
    if (!personal) return expenses
    if (!privateData || !member) return []
    const { entries, profile } = privateData
    return personalLedger([...entries, ...recurringEntries(profile.recurring, today)], expenses, member, profile.sharedLabels)
  }, [personal, privateData, member, expenses, today])
  const monthEntries = useMemo(() => ledgerEntries.filter(e => monthKeyOf(e.date) === viewMonth), [ledgerEntries, viewMonth])
  const privateCategories = useMemo(() => readCategories(privateData?.profile.expenseCategories), [privateData])
  const ledgerCategories = personal ? personalDisplayCategories(privateCategories, categories) : categories

  function changeScope(next: LedgerScope) {
    if (next === scope) return
    if (!disableToaster) toast.dismiss()
    setScope(next)
    setExpenseFilters(null)
    setChoosingMember(false)
  }

  async function saveMember(id: PersonId) {
    const owner = accountGenRef.current
    if (!personalBackend) throw new Error('本人のアカウントを確認できません。')
    setPendingWriteCount(count => count + 1)
    try {
      await personalBackend.saveMember(id)
      if (owner === accountGenRef.current) setChoosingMember(false)
    } finally {
      if (owner === accountGenRef.current) setPendingWriteCount(count => Math.max(0, count - 1))
    }
  }

  const notifyToast = useCallback(
    (kind: 'success' | 'error', message: string) => {
      if (disableToaster) return
      try {
        if (kind === 'success') toast.success(message, { duration: 1650 })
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
  }, [tab, searchingExpenses, scope, choosingMember, calendar, fixedLedger, calendarDisplay.expanded])

  // A toast from a previous scope must not obscure the next form's save destination.
  const dialogSession = dialog?.sessionId
  useLayoutEffect(() => {
    if (!disableToaster && (dialogSession || screen !== 'app')) toast.dismiss()
  }, [disableToaster, dialogSession, screen])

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
    noticeLinks.current = createNoticeLinks(uid, storageRef.current)
    const loaded = readDisplayPreferences(uid, storageRef.current)
    rememberLaunchTheme(loaded.theme, storageRef.current)
    prefsRef.current = loaded
    setPreferences(loaded)
    setPaletteOpen(false)
    setPrefStatus('')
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
    setSettings({})
    setRecorded([])
    setScope('shared')
    setChoosingMember(false)
    setCalendar(false)
    setLedgerDay('')
    setCalendarDisplay(defaultCalendarDisplay)
    setAnalysisViews(initialAnalysisViews)
    setSavingsRanges({})
    setExpenseFilters(null)
    setPendingWriteCount(0)
    setSettingsStatus({ text: '', kind: '' })
    setExportStatus('')
  }, [])

  const applyIncomingData = useCallback(
    (data: RawAppData) => {
      const sortedPlans = sortPlans(data.plans || [])
      setSettings(data.settings || {})
      setRecorded(normalizeExpenses(data.expenses))
      setPlans(sortedPlans)
      if (!dataReadyRef.current) {
        setTab(prefsRef.current.startTab)
      }
      dataReadyRef.current = true
      setDataReady(true)
      setScreen('app')
    },
    [],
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
          setPlans([])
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
    if (demoOnly) {
      startDemo()
      return teardownListeners
    }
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
        setPlans([])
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
  }, [service, demoOnly])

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
    if (demoOnly) {
      if (window.confirm('デモで入力した内容を消して最初に戻しますか？')) startDemo()
      return
    }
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
  }, [clearWriteUI, demoOnly, loadPrefsForUser, service, startDemo, teardownListeners])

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

  const activeLedgerDay = monthKeyOf(ledgerDay) === viewMonth ? ledgerDay
    : viewMonth === curMonth ? todayStr(effectiveNow) : viewMonth + '-01'

  const moveMonth = useCallback((step: number) => {
    setViewMonth((m) => addMonths(m, step))
  }, [])

  function revealAccountMonth(month: string) {
    setViewMonth(month)
    // Panning can put the saved month outside the chart even when viewMonth didn't change.
    setSavingsRanges(prev => {
      const range = prev.shared
      if (!range) return prev
      const visible = month >= addMonths(range.end, 1 - range.months) && month <= range.end
      return { ...prev, shared: { ...range, focus: month, end: visible ? range.end : month } }
    })
  }

  const handleSelectDay = useCallback(
    (date: string) => {
      setCalDayState(date)
      const targetMonth = monthKeyOf(date)
      if (targetMonth !== viewMonth) setViewMonth(targetMonth)
    },
    [viewMonth],
  )

  // Dialog open/close helpers
  function openAccountDialog(editor: AccountEditor) {
    if (scope !== 'shared') return
    const sessionId = dialogSessionSeqRef.current++
    activeDialogSessionRef.current = sessionId
    setDialog({ kind: 'account', sessionId, scope, editor })
    setDialogBusy(false)
    setDialogStatus({ text: '', kind: '' })
  }

  const openRecurringDialog = useCallback((target: LedgerScope = scope) => {
    if (!ledgerReady) return
    const sessionId = dialogSessionSeqRef.current++
    activeDialogSessionRef.current = sessionId
    setDialog({ kind: 'recurring', sessionId, scope: target })
    setDialogBusy(false)
    setDialogStatus({ text: '', kind: '' })
  }, [ledgerReady, scope])

  const openExpenseDialog = (entry: LedgerItem | null, options: { date?: string; fromRecurring?: boolean; series?: Upcoming } = {}) => {
    if (!ledgerReady) return
    const { date = activeLedgerDay, fromRecurring = false, series } = options
    // The personal view shows just one share. Always edit the original amount, split and category.
    const reflected = entry?.sharedTotal != null
    const existing = reflected ? expenses.find(e => 'shared:' + e.id === entry.id) : entry
    if (existing === undefined) return
    const source = reflected ? 'shared' : scope
    const sessionId = dialogSessionSeqRef.current++
    activeDialogSessionRef.current = sessionId
    setDialog({ kind: 'expense', sessionId, existing, scope: source, destination: source, fromRecurring, series, newRuleId: uid(),
      presetDate: fromRecurring ? today : !existing && calendar && !expenseFilters ? date : undefined })
    setDialogBusy(false)
    setDialogStatus({ text: '', kind: '' })
  }

  const openPlanDialog = useCallback((existing: Plan | null, presetDate: string | null = null) => {
    const sessionId = dialogSessionSeqRef.current++
    activeDialogSessionRef.current = sessionId
    setDialog({ kind: 'plan', sessionId, existing, presetDate })
    setDialogBusy(false)
    setDialogStatus({ text: '', kind: '' })
  }, [])

  // Keep only the day and calendar in the picker so sync can update its rows while it is open.
  const entriesOn = (date: string) => ledgerEntries.filter(entry => entry.date === date)
  function openCalendarDay(date: string, target: LedgerScope | 'plans') {
    if (target === 'plans') {
      const matches = plansOn(plans, date, planFilter)
      if (matches.length <= 1) return openPlanDialog(matches[0] ?? null, date)
    } else {
      const matches = entriesOn(date)
      if (matches.length <= 1) return openExpenseDialog(matches[0] ?? null, { date })
    }
    const sessionId = dialogSessionSeqRef.current++
    activeDialogSessionRef.current = sessionId
    setDialog({ kind: 'pickDay', sessionId, date, target })
    setDialogBusy(false)
    setDialogStatus({ text: '', kind: '' })
  }

  const closeDialog = useCallback(() => {
    activeDialogSessionRef.current = null
    setDialog(null)
    setDialogBusy(false)
    setDialogStatus({ text: '', kind: '' })
  }, [])

  useEffect(() => {
    if (privateState.failed && personal && dialog) closeDialog()
  }, [privateState.failed, personal, dialog, closeDialog])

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
    (data: ExpenseWriteInput, schedule?: Schedule) => {
      if (!dialog || dialog.kind !== 'expense') return
      const sessionId = dialog.sessionId
      const b = backendRef.current
      if (!b) return
      const { destination, existing, series } = dialog
      const existingId = existing?.id
      const isPersonal = destination === 'personal'
      const changed = destination !== dialog.scope
      if ((isPersonal || changed) && (personalBackend !== b.personal || !privateReady)) return
      const label = data.kind === 'income' ? '収入' : '支出'
      void runDialogWrite(
        sessionId,
        () => {
          if (existing && changed) {
            if (series && !schedule) throw new Error('繰り返しを確認してください。')
            return b.personal.moveEntry({
              from: dialog.scope, previous: existing, data,
              future: series && schedule ? {
                revision: series.rule.revision, through: today, schedule, newRuleId: dialog.newRuleId,
              } : undefined,
            })
          }
          if (schedule || existing?.occurrence || series) {
            return writeRecurring(b, dialog, today, data, schedule)
          }
          if (isPersonal) {
            const entry = personalInput(data)
            return existingId ? b.personal.updateEntry(existingId, entry) : b.personal.addEntry(entry)
          }
          return existingId ? b.updateExpense(existingId, data) : b.addExpense(data)
        },
        {
          successToast: changed ? (isPersonal ? '個人' : 'ふたり') + 'の家計簿に' + (existing ? '移動しました' : '保存しました')
            : schedule ? (series ? '次回以降の設定を変更しました' : '定期' + label + 'を登録しました')
            : isPersonal ? '個人の家計簿に保存しました' : label + (existingId ? 'を更新しました' : 'を記録しました'),
          onSuccess: () => {
            const first = firstDue(data.date, schedule)
            if (changed) {
              setScope(destination)
              setExpenseFilters(null)
              if (tab === 'analysis') setTab('expenses')
            }
            if (dialog.fromRecurring || (schedule && first > today)) return openRecurringDialog(destination)
            // Keep same-ledger edits in their result list, but reveal new and moved entries.
            if (!changed && existingId && expenseFilters) return
            setExpenseFilters(null)
            setLedgerDay(day => day ? first : '')
            setViewMonth(monthKeyOf(first))
          },
        },
      )
    },
    [dialog, expenseFilters, privateReady, openRecurringDialog, personalBackend, runDialogWrite, tab, today],
  )

  const handleDeleteExpense = useCallback(
    (existingId: string) => {
      if (!dialog || dialog.kind !== 'expense' || dialog.destination !== dialog.scope) return
      const sessionId = dialog.sessionId
      const b = backendRef.current
      if (!b) return
      const isPersonal = dialog.scope === 'personal'
      if (isPersonal && (personalBackend !== b.personal || !ledgerReady)) return
      void runDialogWrite(sessionId, () => {
        if (dialog.series || dialog.existing?.occurrence) return writeRecurring(b, dialog, today, null)
        return isPersonal ? b.personal.deleteEntry(existingId) : b.deleteExpense(existingId)
      }, {
        pendingText: dialog.series ? '終了中…' : '削除中…',
        isDelete: true,
        successToast: dialog.series ? '今後の繰り返しを終了しました' : '記録を削除しました',
        onSuccess: dialog.series ? openRecurringDialog : undefined,
      })
    },
    [dialog, ledgerReady, openRecurringDialog, personalBackend, runDialogWrite, today],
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

  const saveCategoryFor = (target: LedgerScope): SaveCategory => async (id, change) => {
    const owner = accountGenRef.current
    const backend = backendRef.current
    if (!backend) throw new Error('共有データを読み込めません。')
    setPendingWriteCount(count => count + 1)
    try {
      if (target === 'personal') {
        if (!personalBackend || !privateReady || personalBackend !== backend.personal) throw new Error('個人の保存先を確認できません。')
        await personalBackend.saveCategory(id, change)
      } else await backend.saveCategory(id, change)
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
      : (personal ? '個人' : 'ふたり') + (calendar && !expenseFilters ? '・' + dateLabel(activeLedgerDay) : '') + 'の収支を追加'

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
        <main id="screen-app" className={fixedLedger ? 'screen fixed-ledger' : 'screen'}>
          {mode === 'demo' && (
            <div className="demo-banner" id="demo-banner">
              <span>デモ表示（保存されません）</span>
              <span className="spacer" />
              <button type="button" id="btn-exit-demo" className="demo-exit-btn" onClick={exitDemo}>
                {demoOnly ? '最初に戻す' : '終了'}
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

          {ledgerTab && (
            <div className={showingCalendar ? 'calendar-bar' : undefined}>
              <LedgerSwitch scope={scope} onChange={changeScope} />
              {showingCalendar && <CalendarTools display={calendarDisplay} onChange={setCalendarDisplay} />}
            </div>
          )}

          {!ledgerReady && (
            <PersonalSetup data={privateData} failed={privateState.failed} retry={privateState.retry}
              onSave={saveMember} onCancel={member ? () => setChoosingMember(false) : undefined} />
          )}

          {!searchingExpenses && !showingCalendar && !showingAnalysis && ledgerReady && (
            <header className="monthbar page-header">
              <MonthNavigation month={viewMonth} onMove={moveMonth} />
              <SoftGlassButton id="this-month" pull={false} onClick={() => {
                setViewMonth(currentMonthKey(nowFn()))
                if (tab === 'expenses') setLedgerDay(todayStr(nowFn()))
              }}>
                今月
              </SoftGlassButton>
            </header>
          )}

          {(tab === 'expenses' || searchingExpenses) && ledgerReady && (
            <>
              {!expenseFilters && !calendar && (personal && member ? (
                <PersonalSummary entries={monthEntries} member={member} onChange={() => setChoosingMember(true)} />
              ) : (
                <>
                  <BudgetCard
                    viewMonth={viewMonth}
                    expenses={expenses}
                    budgetPolicies={budgetPolicies}
                    now={effectiveNow}
                    onGotoSettings={() => setTab('settings')}
                  />
                  {monthEntries.some(e => e.kind === 'income') && <CashflowSummary entries={monthEntries} label="ふたりの月間収支" />}
                </>
              ))}
              <ExpensesPanel
                viewMonth={viewMonth}
                categories={ledgerCategories}
                expenses={ledgerEntries}
                personal={personal}
                calendar={calendar}
                day={ledgerDay === activeLedgerDay ? ledgerDay : ''}
                today={todayStr(effectiveNow)}
                display={calendarDisplay}
                fixed={fixedLedger}
                onSelectDay={(date, action) => {
                  setLedgerDay(date)
                  if (date) setViewMonth(monthKeyOf(date))
                  if (action === 'open') openCalendarDay(date, scope)
                }}
                onMoveMonth={step => {
                  setLedgerDay('')
                  moveMonth(step)
                }}
                onToday={() => {
                  setViewMonth(currentMonthKey(nowFn()))
                  setLedgerDay('')
                }}
                onChangeCalendar={show => {
                  setCalendar(show)
                  setLedgerDay('')
                }}
                filters={expenseFilters}
                fromAnalysis={tab === 'analysis'}
                onChangeFilters={setExpenseFilters}
                onSelectExpense={openExpenseDialog}
                onOpenRecurring={() => openRecurringDialog()}
              />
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
              onSelectDay={(date, action) => {
                handleSelectDay(date)
                if (action === 'open') openCalendarDay(date, 'plans')
              }}
              onMoveMonth={moveMonth}
              onSelectPlan={(plan) => openPlanDialog(plan)}
            />
          )}

          {showingAnalysis && (
            <AnalysisPanel
              key={scope}
              joint={{ account: personal ? undefined : settings.jointAccount, today, onMonth: setViewMonth, onOpen: openAccountDialog }}
              viewMonth={viewMonth}
              currentMonth={curMonth}
              view={analysisViews[scope]}
              onView={view => setAnalysisViews(prev => ({ ...prev, [scope]: view }))}
              range={savingsRanges[scope]}
              onRange={range => setSavingsRanges(prev => ({ ...prev, [scope]: range }))}
              onMoveMonth={moveMonth}
              onToday={() => setViewMonth(currentMonthKey(nowFn()))}
              personal={personal}
              categories={ledgerCategories}
              expenses={ledgerEntries}
              budgetPolicies={personal ? [] : budgetPolicies}
              preferences={preferences}
              onChangeTrend={updatePreferences}
              onOpenEntries={setExpenseFilters}
            />
          )}

          {tab === 'settings' && (
            <SettingsPanel
              categories={categories}
              onSaveCategory={saveCategoryFor('shared')}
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
              demoOnly={demoOnly}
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
                  onValueChange={next => {
                    if (next !== tab) setExpenseFilters(null)
                    setTab(next)
                  }}
                  highlightClassName="dock-selection"
                  className="glass-dock-tabs"
                  options={[
                    { value: 'expenses', label: '収支', icon: <IconReceipt /> },
                    { value: 'plans', label: '予定', icon: <IconCalendar /> },
                    { value: 'analysis', label: '分析', icon: <IconChart /> },
                    { value: 'settings', label: '設定', icon: <IconSettings /> },
                  ]}
                />
              </nav>

              {ledgerReady && (tab === 'expenses' || tab === 'plans') && (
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

      {dialog?.kind === 'pickDay' && dialog.target === 'plans' && tab === 'plans' && (
        <DayRecordPicker date={dialog.date} title="編集する予定を選択" onClose={closeDialog}>
          {plansOn(plans, dialog.date, planFilter).map(plan => (
            <PlanRow key={plan.id} plan={plan} viewMonth={viewMonth} onSelect={openPlanDialog} />
          ))}
        </DayRecordPicker>
      )}
      {dialog?.kind === 'pickDay' && dialog.target === scope && showingCalendar && (
        <DayRecordPicker date={dialog.date} title="編集する明細を選択" onClose={closeDialog}>
          {entriesOn(dialog.date).map(entry => (
            <EntryRow key={entry.id} entry={entry} categories={ledgerCategories} personal={personal}
              statement={false} onSelectExpense={openExpenseDialog} />
          ))}
        </DayRecordPicker>
      )}
      {dialog?.kind === 'recurring' && dialog.scope === scope && ledgerReady && ledgerTab && (
        <RecurringDialog
          personal={personal}
          today={today}
          categories={personal ? privateCategories : categories}
          rules={personal ? privateData?.profile.recurring : settings.recurring}
          onClose={closeDialog}
          onOpen={series => openExpenseDialog(series ? {
            payer: member ?? 'wataru', ...series.rule.entry, id: series.id, date: series.next,
          } : null, { fromRecurring: true, series })}
        />
      )}

      {dialog?.kind === 'expense' && ledgerReady && ledgerTab && (
        <ExpenseDialog
          source={dialog.scope}
          destination={dialog.destination}
          reflected={personal && dialog.scope === 'shared'}
          member={member}
          onDestination={destination => {
            setDialog({ ...dialog, destination })
            setDialogStatus({ text: '', kind: '' })
          }}
          setup={dialog.destination === 'personal' && !privateReady
            ? <PersonalSetup data={privateData} failed={privateState.failed} retry={privateState.retry} onSave={saveMember} />
            : null}
          presetDate={dialog.presetDate}
          categories={dialog.destination === 'personal' ? privateCategories : categories}
          onSaveCategory={saveCategoryFor(dialog.destination)}
          key={dialog.sessionId}
          open={true}
          existing={dialog.existing}
          fromRecurring={dialog.fromRecurring}
          series={dialog.series}
          viewMonth={expenseFilters ? expenseFilters.month || curMonth : viewMonth}
          now={effectiveNow}
          busy={dialogBusy}
          status={dialogStatus}
          onClose={dialog.fromRecurring && !dialogBusy ? () => openRecurringDialog() : closeDialog}
          onSubmit={handleSaveExpense}
          onDelete={handleDeleteExpense}
          onValidationError={(text) => setDialogStatus({ text, kind: 'error' })}
        />
      )}

      {dialog?.kind === 'account' && scope === 'shared' && showingAnalysis && noticeLinks.current && (
        <JointAccountDialog
          key={dialog.sessionId}
          links={noticeLinks.current}
          editor={dialog.editor}
          account={settings.jointAccount}
          today={today}
          busy={dialogBusy}
          status={dialogStatus}
          onClose={closeDialog}
          onError={text => setDialogStatus({ text, kind: 'error' })}
          onSubmit={(change, afterSave) => {
            const backend = backendRef.current
            if (!backend) return
            const remove = change.next === null
            void runDialogWrite(dialog.sessionId, () => backend.changeJointAccount(change), {
              isDelete: remove,
              pendingText: remove ? '削除中…' : '保存中…',
              successToast: change.type === 'deposits' ? change.next.length + '件の入金を記録しました' :
                remove ? '記録を削除しました' : change.type === 'config' ? '口座の設定を保存しました' : '入出金を記録しました',
              onSuccess: () => {
                if (afterSave && !afterSave()) notifyToast('error', '記録は保存しましたが、この端末に名義の設定を保存できませんでした。')
                if (change.type === 'entry' && change.next) revealAccountMonth(monthKeyOf(change.next.date))
                if (change.type === 'deposits') revealAccountMonth(monthKeyOf(change.next.map(item => item.date).sort().at(-1)))
                if (change.type === 'config' && (!change.previous || viewMonth < monthKeyOf(change.next.date))) revealAccountMonth(curMonth)
              },
            })
          }}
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
