import { test as base, expect, type Page } from '@playwright/test'
import { E2E_NOW } from './data'

type Options = { disableWebGL2: boolean }

declare global {
  interface Window {
    /** Calls made by the app before a test's explicit capability probe. */
    __e2eWebGL2Calls: number
  }
}

export const test = base.extend<Options>({
  disableWebGL2: [false, { option: true }],
  page: async ({ page, context, baseURL, disableWebGL2 }, use, testInfo) => {
    if (baseURL !== 'http://127.0.0.1:4178') throw new Error('E2E must only use its isolated loopback server.')
    const forbiddenRequests: string[] = []
    const runtimeErrors: string[] = []
    const observePage = (observed: Page) => {
      observed.on('pageerror', (error) => runtimeErrors.push(`pageerror: ${error.message}`))
      observed.on('console', (message) => {
        if (message.type() === 'error') runtimeErrors.push(`console.error: ${message.text()}`)
      })
    }
    observePage(page)
    context.on('page', observePage)
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.origin === baseURL) {
        await route.continue()
      } else {
        forbiddenRequests.push(`${route.request().method()} ${url.href}`)
        await route.abort('blockedbyclient')
      }
    })
    // The preview server needs no HMR socket. Block every socket before it connects.
    await context.routeWebSocket(/.*/, (socket) => {
      forbiddenRequests.push(`WebSocket ${socket.url()}`)
      socket.close({ code: 1008, reason: 'No WebSockets in isolated UI tests' })
    })
    await page.clock.setFixedTime(new Date(E2E_NOW))
    await context.addInitScript(({ disabled }) => {
      window.__e2eWebGL2Calls = 0
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, contextId: string, ...args: unknown[]) {
        if (contextId === 'webgl2') {
          window.__e2eWebGL2Calls++
          if (disabled) return null
        }
        return Reflect.apply(original, this, [contextId, ...args])
      } as typeof original
    }, { disabled: disableWebGL2 })

    try {
      await page.goto('/')
      await expect(page.locator('html')).toHaveAttribute('data-e2e-backend', 'memory')
      await expect(page.locator('#screen-app')).toBeVisible()
      await use(page)
    } finally {
      if (!page.isClosed()) {
        const capabilities = await page.evaluate(() => {
          const webgl2CallsBeforeCapabilityProbe = window.__e2eWebGL2Calls
          const canvas = document.createElement('canvas')
          const gl = canvas.getContext('webgl2')
          const webgl2Available = !!gl
          gl?.getExtension('WEBGL_lose_context')?.loseContext()
          return {
            userAgent: navigator.userAgent,
            webgl2Available,
            webgl2CallsBeforeCapabilityProbe,
            glassReadyCount: document.querySelectorAll('[data-glass-ready]').length,
            colorScheme: document.documentElement.dataset.colorScheme,
            viewport: { width: innerWidth, height: innerHeight },
          }
        }).catch((error: Error) => ({ measurementError: error.message }))
        await testInfo.attach('browser-capabilities.json', {
          body: JSON.stringify({
            browserVersion: context.browser()?.version(),
            disableWebGL2,
            ...capabilities,
            forbiddenRequests,
            runtimeErrors,
          }, null, 2),
          contentType: 'application/json',
        })
      }
      expect(forbiddenRequests, 'All external HTTP and WebSocket requests must be absent.').toEqual([])
      expect(runtimeErrors, 'The real browser must report no uncaught errors or console errors.').toEqual([])
    }
  },
})

export { expect }
