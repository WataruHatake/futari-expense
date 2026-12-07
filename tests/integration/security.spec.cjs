'use strict';

const {
  test, expect, openApp, signIn, accounts, resetFirestore,
  readDocument, readCollection, chooseMonth
} = require('./helpers.cjs');

// These records and accounts are fictional; no production credentials are used.
const records = [
  {
    collection: 'expenses', id: 'security-expense',
    data: {
      date: '2026-12-07', category: 'food', amount: 1300, payer: 'wataru',
      memo: '架空の共有支出・認可確認', ts: 1796601600000,
      splitMode: null, splitPctWataru: null, splitAmtWataru: null, splitAmtYuna: null
    }
  },
  {
    collection: 'plans', id: 'security-plan',
    data: {
      date: '2026-12-08', title: '架空の共有予定・認可確認',
      who: 'both', time: '12:00', memo: '実在しない予定'
    }
  },
  {
    collection: 'settings', id: 'main',
    data: { budgetHistory: { '2026-12': { budget: 9000, leftoverMode: 'carry' } } }
  }
];

async function seedAsAuthorizedUser(page) {
  await page.evaluate(async rows => {
    const batch = fb.db.batch();
    for (const row of rows) {
      batch.set(fb.db.collection(row.collection).doc(row.id), row.data);
    }
    await batch.commit();
  }, records);
}

// These are real Firebase SDK calls. Reads explicitly bypass the local cache;
// denied writes must reject after Firestore Emulator evaluates the rules.
async function tryForbiddenOperations(page, record) {
  return page.evaluate(async row => {
    const collection = fb.db.collection(row.collection);
    const existing = collection.doc(row.id);
    const created = collection.doc('forbidden-create');
    const operations = {
      get: () => existing.get({ source: 'server' }),
      list: () => collection.get({ source: 'server' }),
      create: () => created.set(row.data),
      update: () => existing.update({ forbiddenChange: 'must never be stored' }),
      delete: () => existing.delete()
    };
    const results = {};
    for (const [name, operation] of Object.entries(operations)) {
      try {
        await operation();
        results[name] = 'UNEXPECTED_SUCCESS';
      } catch (error) {
        results[name] = error.code;
      }
    }
    return results;
  }, record);
}

test.beforeEach(async () => {
  await resetFirestore();
});

for (const identity of ['authenticated outsider', 'signed-out visitor']) {
  test(`${identity} cannot get/list/create/update/delete expenses, plans, or budgets`, async ({ browser }) => {
    const owner = await openApp(browser, accounts.alpha);
    await seedAsAuthorizedUser(owner.page);
    const visitor = await openApp(browser, null);

    if (identity === 'authenticated outsider') {
      await signIn(visitor.page, accounts.outsider);
      await expect(visitor.page.locator('#screen-load-error')).toBeVisible();
      await expect(visitor.page.locator('#load-error-message')).toContainText('アクセス権限');
      const identity = await visitor.page.evaluate(async () => {
        const token = await fb.auth.currentUser.getIdTokenResult();
        return {
          email: fb.auth.currentUser.email,
          provider: token.claims.firebase.sign_in_provider
        };
      });
      expect(identity).toEqual({ email: accounts.outsider.email, provider: 'password' });
    } else {
      expect(await visitor.page.evaluate(() => fb.auth.currentUser)).toBeNull();
      await expect(visitor.page.locator('#screen-login')).toBeVisible();
    }
    await expect(visitor.page.locator('#screen-app')).toBeHidden();

    for (const row of records) {
      await test.step(`${row.collection}: server rejects every operation and preserves the original`, async () => {
        expect(await tryForbiddenOperations(visitor.page, row)).toEqual({
          get: 'permission-denied', list: 'permission-denied',
          create: 'permission-denied', update: 'permission-denied', delete: 'permission-denied'
        });
        expect(await readDocument(owner.page, `${row.collection}/${row.id}`)).toEqual(row.data);
        expect(await readDocument(owner.page, `${row.collection}/forbidden-create`)).toBeNull();
        expect(await readCollection(owner.page, row.collection)).toEqual([{ id: row.id, ...row.data }]);
      });
    }
  });
}

test('switching a previously authorized browser to an outsider never redisplays the cached shared screen', async ({ browser }) => {
  const { page } = await openApp(browser, accounts.alpha);
  await seedAsAuthorizedUser(page);
  await chooseMonth(page, '2026-12');
  await expect(page.locator('[data-expense="security-expense"]')).toBeVisible();

  await page.locator('[data-tab="settings"]').click();
  await page.locator('#btn-logout').click();
  await expect(page.locator('#screen-login')).toBeVisible();
  await expect(page.locator('#screen-app')).toBeHidden();

  // Observe the whole transition, not merely the final error screen: a cached
  // snapshot must not briefly make the shared app visible for the outsider.
  // Existing hidden DOM nodes / SDK memory are not wiped by the app on logout;
  // this checks visible UI, cleared app state after denial, and server access.
  await page.evaluate(() => {
    window.__securityAppWasShown = false;
    window.__securityAppObserver = new MutationObserver(mutations => {
      for (const mutation of mutations) {
        const oldClasses = mutation.oldValue || '';
        if (!oldClasses.split(/\s+/).includes('hidden')) window.__securityAppWasShown = true;
      }
      if (!document.getElementById('screen-app').classList.contains('hidden')) {
        window.__securityAppWasShown = true;
      }
    });
    window.__securityAppObserver.observe(document.getElementById('screen-app'), {
      attributes: true, attributeFilter: ['class'], attributeOldValue: true
    });
  });

  await signIn(page, accounts.outsider);
  await expect(page.locator('#load-error-message')).toContainText('アクセス権限');
  await expect(page.locator('#screen-load-error')).toBeVisible();
  await expect(page.locator('#screen-app')).toBeHidden();
  await expect(page.locator('#backdrop')).toBeHidden();
  const result = await page.evaluate(() => {
    window.__securityAppObserver.disconnect();
    return {
      shown: window.__securityAppWasShown,
      dataReady: state.dataReady,
      expenses: state.expenses.length,
      plans: state.plans.length,
      budgets: state.budgetPolicies.length
    };
  });
  expect(result).toEqual({ shown: false, dataReady: false, expenses: 0, plans: 0, budgets: 0 });

  // Server denial is checked even when this same SDK has an authorized cache.
  const denial = await page.evaluate(async () => {
    try {
      await fb.db.collection('expenses').doc('security-expense').get({ source: 'server' });
      return 'UNEXPECTED_SUCCESS';
    } catch (error) {
      return error.code;
    }
  });
  expect(denial).toBe('permission-denied');

  await page.locator('#btn-switch-account').click();
  await expect(page.locator('#screen-login')).toBeVisible();
  await signIn(page, accounts.beta);
  await expect(page.locator('#screen-app')).toBeVisible();
  await page.locator('[data-tab="expenses"]').click();
  await expect(page.locator('[data-expense="security-expense"]')).toBeVisible();
  expect(await readDocument(page, 'expenses/security-expense')).toEqual(records[0].data);
});

test('Auth Emulator rejects an incorrect password before shared data becomes available', async ({ browser }) => {
  const { page } = await openApp(browser, null);
  const result = await page.evaluate(async email => {
    try {
      await fb.auth.signInWithEmailAndPassword(email, 'deliberately-incorrect-password');
      return 'UNEXPECTED_SUCCESS';
    } catch (error) {
      return error.code;
    }
  }, accounts.alpha.email);
  // The emulator/API may use the non-enumerating error instead of wrong-password.
  expect(['auth/wrong-password', 'auth/invalid-credential', 'auth/invalid-login-credentials']).toContain(result);
  expect(await page.evaluate(() => fb.auth.currentUser)).toBeNull();
  await expect(page.locator('#screen-login')).toBeVisible();
  await expect(page.locator('#screen-app')).toBeHidden();
});
