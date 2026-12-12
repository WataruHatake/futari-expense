import { defineConfig, devices } from '@playwright/test'

const viewports = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 414, height: 896 },
  { width: 430, height: 932 },
]

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // A regression fails the job on the first attempt; retries cannot hide it.
  retries: 0,
  // Give WebKit's real compositor the full host resources, including on software GPUs.
  workers: 1,
  globalTimeout: 20 * 60_000,
  // Real WebKit compositing plus multi-step form flows can be slow on software GPUs.
  timeout: 60_000,
  expect: { timeout: 7_000 },
  outputDir: 'test-results/webkit',
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['json', { outputFile: 'test-results/webkit-results.json' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:4178',
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: { mode: 'on', fullPage: true },
    video: 'off',
    actionTimeout: 20_000,
    navigationTimeout: 15_000,
  },
  projects: viewports.flatMap((viewport) => (['light', 'dark'] as const).map((colorScheme) => ({
    name: `webkit-${viewport.width}-${colorScheme}`,
    use: {
      ...devices['iPhone 13'],
      browserName: 'webkit' as const,
      viewport,
      screen: viewport,
      colorScheme,
    },
  }))),
  webServer: {
    command: 'npm run build:e2e && npm run preview:e2e',
    url: 'http://127.0.0.1:4178',
    // Never reuse a server that may accidentally be serving the production entry.
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
