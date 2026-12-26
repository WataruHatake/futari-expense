import { PALETTES } from './constants'
import type { AppTab, DisplayPreferences, PaletteId, ThemeMode } from './types'

export const DEFAULT_PREFERENCES: DisplayPreferences = {
  theme: 'auto',
  palette: 'original',
  startTab: 'expenses',
  trendMonths: 6,
  trendDirection: 'horizontal',
}

export function preferenceStorageKey(uid: string | null | undefined): string | null {
  return uid ? `futari-expense.display.v1.${uid}` : null
}

// The pre-auth hint in index.html contains only the mode, never a user id or ledger data.
const LAUNCH_THEME_KEY = 'futari-expense.launch-theme.v1'

export function readLaunchTheme(storage?: Pick<Storage, 'getItem'> | null): ThemeMode {
  try {
    const mode = storage?.getItem(LAUNCH_THEME_KEY)
    if (mode === 'dark' || mode === 'light') return mode
  } catch { /* Storage may be blocked. */ }
  return 'auto'
}

export function rememberLaunchTheme(theme: ThemeMode, storage?: Pick<Storage, 'setItem'> | null) {
  try {
    storage?.setItem(LAUNCH_THEME_KEY, theme)
  } catch { /* This hint is optional. */ }
}

export function readDisplayPreferences(
  uid: string | null | undefined,
  storage?: Pick<Storage, 'getItem'> | null,
): DisplayPreferences {
  const key = preferenceStorageKey(uid)
  let saved: Partial<DisplayPreferences> | null = null
  if (key && storage) {
    try {
      const raw = storage.getItem(key)
      saved = raw ? (JSON.parse(raw) as Partial<DisplayPreferences>) : null
    } catch {
      /* 閲覧データを利用できない場合は初期値で開く */
    }
  }
  const theme = saved?.theme
  const startTab = saved?.startTab
  const palette = saved?.palette
  return {
    theme: theme === 'auto' || theme === 'light' || theme === 'dark' ? theme : 'auto',
    palette:
      typeof palette === 'string' && Object.prototype.hasOwnProperty.call(PALETTES, palette)
        ? (palette as PaletteId)
        : 'original',
    trendMonths: saved?.trendMonths === 3 || saved?.trendMonths === 12 ? saved.trendMonths : 6,
    trendDirection: saved?.trendDirection === 'vertical' ? 'vertical' : 'horizontal',
    startTab:
      startTab === 'expenses' || startTab === 'plans' || startTab === 'analysis' || startTab === 'settings'
        ? (startTab as AppTab)
        : 'expenses',
  }
}

export function writeDisplayPreferences(
  uid: string | null | undefined,
  prefs: DisplayPreferences,
  storage?: Pick<Storage, 'setItem'> | null,
): string {
  const key = preferenceStorageKey(uid)
  if (!key) return 'デモでは今回の表示にだけ適用します。'
  try {
    if (!storage) throw new Error('storage unavailable')
    storage.setItem(key, JSON.stringify(prefs))
    rememberLaunchTheme(prefs.theme, storage)
    return 'この端末に保存しました。'
  } catch {
    return 'この端末に保存できませんでした。今回の表示にだけ適用します。'
  }
}

export function resolveColorScheme(theme: ThemeMode, systemDark: boolean): 'light' | 'dark' {
  return theme === 'dark' || (theme === 'auto' && systemDark) ? 'dark' : 'light'
}

export function applyDocumentTheme(
  prefs: Pick<DisplayPreferences, 'theme' | 'palette'>,
  systemDark: boolean,
  root: HTMLElement = document.documentElement,
): 'light' | 'dark' {
  const scheme = resolveColorScheme(prefs.theme, systemDark)
  if (root.dataset.colorScheme !== scheme) {
    root.classList.toggle('soften-light', root.dataset.colorScheme === 'dark' && scheme === 'light')
  }
  root.setAttribute('data-color-scheme', scheme)
  root.setAttribute('data-palette', prefs.palette)
  // Trigger Liquid Glass engine's MutationObserver (watches class/data-theme/style) on palette & scheme changes.
  root.setAttribute('data-theme', `${prefs.palette}-${scheme}`)
  root.classList.toggle('dark', scheme === 'dark')
  return scheme
}
