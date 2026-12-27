import { act, fireEvent, render } from '@testing-library/react'

import App from '@/App'

import {
  createMockFirebaseService,
  installMatchMedia,
  makeMemoryStorage,
  type MockRecords,
} from './mock-service'

const FIXED_NOW = new Date('2026-12-06T03:00:00Z')

export async function flush() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()
  })
}

export async function startTestApp(options: {
  now?: () => Date
  records?: MockRecords
  user?: { uid: string; email?: string } | null
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
  darkMode?: boolean
  rejectInitialReads?: boolean
  onReload?: (href: string) => void
  onConfirm?: (msg: string) => boolean
  href?: string
} = {}) {
  const media = installMatchMedia(!!options.darkMode)
  const storage = options.storage !== undefined ? options.storage : makeMemoryStorage()
  const mock = createMockFirebaseService({
    records: options.records,
    user: options.user,
    rejectInitialReads: options.rejectInitialReads,
  })
  const view = render(
    <App
      service={mock.service}
      storage={storage}
      now={options.now ?? (() => new Date(FIXED_NOW.getTime()))}
      onReload={options.onReload}
      onConfirm={options.onConfirm}
      getLocationHref={() => options.href ?? 'https://example.test/futari-expense/'}
      disableToaster
    />,
  )
  await flush()

  function selectTab(label: '収支' | '予定' | '分析' | '設定') {
    const nav = document.querySelector('nav[aria-label="表示切り替え"]')!
    const btn = Array.from(nav.querySelectorAll('button')).find((b) => b.textContent?.includes(label))
    if (!btn) throw new Error(`Tab not found: ${label}`)
    fireEvent.click(btn)
  }

  return {
    ...view,
    mock,
    media,
    storage,
    selectTab,
    byId: <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T | null,
    input(id: string, value: string) {
      const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement
      fireEvent.change(el, { target: { value } })
    },
  }
}
