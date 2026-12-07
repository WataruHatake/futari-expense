'use strict';

const assert = require('node:assert/strict');
const { test: base, expect } = require('@playwright/test');
const { projectId, baseURL, authURL, firestoreURL, sdkVersion, accounts, assertSafeEnvironment, localFetch } = require('./config.cjs');
const unexpected = [];
const blockedOAuthPreloads = [];

const test = base.extend({
  _isolation: [async ({ browser }, use, testInfo) => {
    unexpected.length = 0;
    blockedOAuthPreloads.length = 0;
    try { await use(); }
    finally {
      await Promise.all(browser.contexts().map(context => context.close()));
      await testInfo.attach('network-isolation', {
        body: JSON.stringify({ blockedOAuthPreloads, unexpected }, null, 2), contentType: 'application/json'
      });
      expect(unexpected, 'No external request, unexpected CSP violation or uncaught page error is allowed').toEqual([]);
    }
  }, { auto: true }]
});

async function resetFirestore() {
  assertSafeEnvironment({ running: true });
  await localFetch(`${firestoreURL}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: 'DELETE' });
}

async function signIn(page, account) {
  return page.evaluate(async credentials => {
    const result = await firebase.auth().signInWithEmailAndPassword(credentials.email, credentials.password);
    return { uid: result.user.uid, email: result.user.email };
  }, account);
}

async function openApp(browser, account = accounts.alpha) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo', serviceWorkers: 'block' });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if ([baseURL, authURL, firestoreURL].includes(url.origin)) await route.continue();
    else { unexpected.push(`Blocked request: ${url.origin}${url.pathname}`); await route.abort('blockedbyclient'); }
  });
  await context.exposeBinding('__reportIntegrationViolation', (_, violation) => {
    // Auth 10.12.2 proactively loads Google's popup/redirect resolver on Safari.
    // Password sign-in to Auth Emulator works without it. Keep the real SDK and
    // app initialization intact and keep CSP ENFORCING the external-script block.
    // Only this exact, known blocked preload is expected; no external URL is allowed.
    const url = new URL(violation.blockedURI, baseURL);
    if (violation.disposition === 'enforce' && violation.directive === 'script-src-elem'
        && url.origin === 'https://apis.google.com' && url.pathname === '/js/api.js'
        && /^\?onload=__iframefcb\d+$/.test(url.search)) {
      blockedOAuthPreloads.push(violation);
    } else unexpected.push(`CSP: ${violation.directive} ${violation.blockedURI}`);
  });
  await context.addInitScript(() => {
    window.addEventListener('securitypolicyviolation', event => {
      window.__reportIntegrationViolation({ directive: event.effectiveDirective,
        blockedURI: event.blockedURI, disposition: event.disposition });
    });
  });
  const page = await context.newPage();
  page.on('pageerror', error => unexpected.push(`Page error: ${error.message}`));
  await page.goto(baseURL);
  await expect(page.locator('#screen-login')).toBeVisible();
  const actual = await page.evaluate(() => ({ projectId: firebase.app().options.projectId, sdkVersion: firebase.SDK_VERSION }));
  assert.deepEqual(actual, { projectId, sdkVersion });
  if (account) {
    await signIn(page, account);
    if (account.email === accounts.outsider.email) await expect(page.locator('#screen-load-error')).toBeVisible();
    else await expect(page.locator('#screen-app')).toBeVisible();
  }
  return { context, page };
}

async function readDocument(page, documentPath) {
  return page.evaluate(async docPath => {
    const snap = await firebase.firestore().doc(docPath).get({ source: 'server' });
    if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) throw new Error('Expected acknowledged server data');
    return snap.exists ? snap.data() : null;
  }, documentPath);
}

async function readCollection(page, collectionPath) {
  return page.evaluate(async colPath => {
    const snap = await firebase.firestore().collection(colPath).get({ source: 'server' });
    if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) throw new Error('Expected acknowledged server data');
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  }, collectionPath);
}

async function chooseMonth(page, month) {
  assert.match(month, /^\d{4}-(0[1-9]|1[0-2])$/);
  const current = await page.evaluate(() => state.viewMonth);
  const ordinal = key => Number(key.slice(0, 4)) * 12 + Number(key.slice(5));
  const delta = ordinal(month) - ordinal(current);
  assert.ok(Math.abs(delta) <= 240, 'Test month is unexpectedly far from the system clock');
  for (let step = 0; step < Math.abs(delta); step++) {
    await page.locator(delta < 0 ? '#prev-month' : '#next-month').click();
  }
  await expect.poll(() => page.evaluate(() => state.viewMonth)).toBe(month);
}

module.exports = { test, expect, openApp, signIn, accounts, resetFirestore, readDocument, readCollection, chooseMonth };
