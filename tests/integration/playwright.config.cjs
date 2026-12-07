'use strict';

const { defineConfig } = require('@playwright/test');
const { baseURL, assertSafeEnvironment } = require('./config.cjs');
assertSafeEnvironment({ running: true });

module.exports = defineConfig({
  testDir: __dirname,
  testMatch: '*.spec.cjs',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60000,
  expect: { timeout: 15000 },
  forbidOnly: true,
  globalSetup: require.resolve('./global-setup.cjs'),
  outputDir: '../../test-results/integration',
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL,
    viewport: { width: 390, height: 844 },
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    serviceWorkers: 'block',
    actionTimeout: 15000,
    navigationTimeout: 15000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } }],
  webServer: {
    command: 'node tests/integration/serve.cjs',
    cwd: require('./config.cjs').root,
    url: `${baseURL}/__health`,
    reuseExistingServer: false,
    timeout: 15000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 3000 }
  }
});
