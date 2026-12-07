'use strict';

// The pages below run index.html and its real Firebase compat SDK. Only the
// connection configuration is redirected by the local server to the emulators.
const {
  test, expect, openApp, accounts, resetFirestore,
  readDocument, readCollection, chooseMonth
} = require('./helpers.cjs');

const MONTH = '2026-12';
const DATE = MONTH + '-12';
const expenseRow = (page, id) => page.locator('#expense-list [data-expense="' + id + '"]');
const planRow = (page, id) => page.locator('#plan-list [data-plan="' + id + '"]');

test.beforeEach(async () => {
  await resetFirestore();
});

async function pair(browser) {
  const [alpha, beta] = await Promise.all([
    openApp(browser, accounts.alpha), openApp(browser, accounts.beta)
  ]);
  await Promise.all([chooseMonth(alpha.page, MONTH), chooseMonth(beta.page, MONTH)]);
  return [alpha.page, beta.page];
}

async function tab(page, name) {
  await page.locator('[data-tab="' + name + '"]').click();
}

async function expenseDraft(page, amount, memo) {
  await tab(page, 'expenses');
  await page.locator('#fab').click();
  await page.locator('#f-date').fill(DATE);
  await page.locator('#f-amount').fill(String(amount));
  await page.locator('#f-memo').fill(memo);
}

async function addExpense(page, amount = 1200, memo = '架空の夕食') {
  await expenseDraft(page, amount, memo);
  await page.locator('#f-save').click();
  await expect(page.locator('#backdrop')).toBeHidden();
  const records = await readCollection(page, 'expenses');
  const record = records.find(value => value.memo === memo);
  expect(record, 'the acknowledged expense exists on the emulator').toBeTruthy();
  return record.id;
}

async function planDraft(page, title, time = '12:30', memo = '架空の予定メモ') {
  await tab(page, 'plans');
  await page.locator('#fab').click();
  await page.locator('#p-date').fill(DATE);
  await page.locator('#p-title').fill(title);
  await page.locator('#p-time').fill(time);
  await page.locator('#p-memo').fill(memo);
}

async function addPlan(page, title = '架空の公園散歩') {
  await planDraft(page, title);
  await page.locator('#p-save').click();
  await expect(page.locator('#backdrop')).toBeHidden();
  const records = await readCollection(page, 'plans');
  const record = records.find(value => value.title === title);
  expect(record, 'the acknowledged plan exists on the emulator').toBeTruthy();
  return record.id;
}

async function budgetDraft(page, month, budget, mode) {
  await chooseMonth(page, month);
  await tab(page, 'settings');
  await page.locator('#set-budget').fill(String(budget));
  await page.locator('[data-mode="' + mode + '"]').click();
}

async function savedBudget(page) {
  await expect(page.locator('#settings-saved')).toContainText('保存しました');
  await expect(page.locator('#btn-save-settings')).toBeEnabled();
}

async function restartApp(page) {
  // Verify restoration after server acknowledgement and a clean SDK restart.
  // Close live Listen/Write streams before navigation instead of ignoring the
  // access-control errors WebKit can emit when navigation interrupts them.
  await page.evaluate(async () => {
    const db = firebase.firestore();
    await db.waitForPendingWrites();
    await db.terminate();
  });
  await page.reload();
  await expect(page.locator('#screen-app')).toBeVisible();
}

async function expectRecordState(page, collection, id, fields) {
  await expect.poll(() => page.evaluate(({ collection, id, keys }) => {
    const record = state[collection].find(value => value.id === id);
    if (!record) return null;
    return Object.fromEntries(keys.map(key => [key, record[key]]));
  }, { collection, id, keys: Object.keys(fields) })).toEqual(fields);
}

test('two authenticated accounts synchronize expense creation, edits, and deletion', async ({ browser }) => {
  const [alpha, beta] = await pair(browser);
  const id = await addExpense(alpha, 1200, '架空の夕食');
  await expect(expenseRow(beta, id)).toContainText('架空の夕食');
  await expect(expenseRow(beta, id)).toContainText('1,200');

  await expenseRow(beta, id).click();
  await beta.locator('#f-amount').fill('1850');
  await beta.locator('#f-memo').fill('架空の夕食・変更');
  await beta.locator('#f-save').click();
  await expect(beta.locator('#backdrop')).toBeHidden();
  await expect(expenseRow(alpha, id)).toContainText('架空の夕食・変更');
  await expect(expenseRow(alpha, id)).toContainText('1,850');
  expect(await readDocument(alpha, 'expenses/' + id)).toMatchObject({ amount: 1850, memo: '架空の夕食・変更' });

  await expenseRow(alpha, id).click();
  await alpha.locator('#f-delete').click();
  await alpha.locator('#f-delete').click();
  await expect(alpha.locator('#backdrop')).toBeHidden();
  await expect(expenseRow(beta, id)).toHaveCount(0);
  expect(await readDocument(beta, 'expenses/' + id)).toBeNull();
});

test('two authenticated accounts synchronize plan creation, edits, and deletion', async ({ browser }) => {
  const [alpha, beta] = await pair(browser);
  await tab(alpha, 'plans');
  const id = await addPlan(beta, '架空の公園散歩');
  await expect(planRow(alpha, id)).toContainText('架空の公園散歩');

  await planRow(alpha, id).click();
  await alpha.locator('#p-title').fill('架空の美術館');
  await alpha.locator('#p-time').fill('15:45');
  await alpha.locator('#p-save').click();
  await expect(alpha.locator('#backdrop')).toBeHidden();
  await expect(planRow(beta, id)).toContainText('架空の美術館');
  await expect(planRow(beta, id)).toContainText('15:45');
  expect(await readDocument(beta, 'plans/' + id)).toMatchObject({ title: '架空の美術館', time: '15:45' });

  await planRow(beta, id).click();
  await beta.locator('#p-delete').click();
  await beta.locator('#p-delete').click();
  await expect(beta.locator('#backdrop')).toBeHidden();
  await expect(planRow(alpha, id)).toHaveCount(0);
  expect(await readDocument(alpha, 'plans/' + id)).toBeNull();
});

test('simultaneous expense edits converge to one complete server-accepted update', async ({ browser }) => {
  const [alpha, beta] = await pair(browser);
  const id = await addExpense(alpha);
  await expect(expenseRow(beta, id)).toBeVisible();
  await Promise.all([expenseRow(alpha, id).click(), expenseRow(beta, id).click()]);
  await expect(alpha.locator('#f-amount')).toHaveValue('1200');
  await expect(beta.locator('#f-amount')).toHaveValue('1200');

  const first = { amount: 2100, memo: '架空の編集A' };
  const second = { amount: 3200, memo: '架空の編集B' };
  await alpha.locator('#f-amount').fill(String(first.amount));
  await alpha.locator('#f-memo').fill(first.memo);
  await beta.locator('#f-amount').fill(String(second.amount));
  await beta.locator('#f-memo').fill(second.memo);
  await Promise.all([alpha.locator('#f-save').click(), beta.locator('#f-save').click()]);
  await Promise.all([
    expect(alpha.locator('#backdrop')).toBeHidden(), expect(beta.locator('#backdrop')).toBeHidden()
  ]);

  // The app deliberately uses last-write-wins updates. Client scheduling must
  // not predetermine which account wins, and fields must not be mixed.
  const server = await readDocument(alpha, 'expenses/' + id);
  const winner = { amount: server.amount, memo: server.memo };
  expect([first, second]).toContainEqual(winner);
  for (const page of [alpha, beta]) {
    await expectRecordState(page, 'expenses', id, winner);
    await expect(expenseRow(page, id)).toContainText(winner.memo);
    await expect(expenseRow(page, id)).toContainText(winner.amount.toLocaleString('en-US'));
  }
  expect(await readCollection(beta, 'expenses')).toHaveLength(1);
});

test('simultaneous plan edits converge without combining fields from different drafts', async ({ browser }) => {
  const [alpha, beta] = await pair(browser);
  await tab(beta, 'plans');
  const id = await addPlan(alpha);
  await expect(planRow(beta, id)).toBeVisible();
  await Promise.all([planRow(alpha, id).click(), planRow(beta, id).click()]);
  await expect(alpha.locator('#p-title')).toHaveValue('架空の公園散歩');
  await expect(beta.locator('#p-title')).toHaveValue('架空の公園散歩');

  const first = { title: '架空の予定A', time: '10:15', memo: '架空メモA' };
  const second = { title: '架空の予定B', time: '18:45', memo: '架空メモB' };
  for (const [page, draft] of [[alpha, first], [beta, second]]) {
    await page.locator('#p-title').fill(draft.title);
    await page.locator('#p-time').fill(draft.time);
    await page.locator('#p-memo').fill(draft.memo);
  }
  await Promise.all([alpha.locator('#p-save').click(), beta.locator('#p-save').click()]);
  await Promise.all([
    expect(alpha.locator('#backdrop')).toBeHidden(), expect(beta.locator('#backdrop')).toBeHidden()
  ]);
  const server = await readDocument(alpha, 'plans/' + id);
  const winner = { title: server.title, time: server.time, memo: server.memo };
  expect([first, second]).toContainEqual(winner);
  for (const page of [alpha, beta]) {
    await expectRecordState(page, 'plans', id, winner);
    await expect(planRow(page, id)).toContainText(winner.title);
    await expect(planRow(page, id)).toContainText(winner.time);
  }
  expect(await readCollection(beta, 'plans')).toHaveLength(1);
});

for (const kind of ['expense', 'plan']) {
  test('a stale ' + kind + ' edit cannot recreate a record deleted by the other account', async ({ browser }) => {
    const [alpha, beta] = await pair(browser);
    const collection = kind === 'expense' ? 'expenses' : 'plans';
    const prefix = kind === 'expense' ? 'f' : 'p';
    const row = kind === 'expense' ? expenseRow : planRow;
    await tab(beta, collection);
    const id = kind === 'expense' ? await addExpense(alpha) : await addPlan(alpha);
    await expect(row(beta, id)).toBeVisible();
    await Promise.all([row(alpha, id).click(), row(beta, id).click()]);
    const draftField = kind === 'expense' ? '#f-memo' : '#p-title';
    await alpha.locator(draftField).fill('削除後も残る架空の下書き');

    await beta.locator('#' + prefix + '-delete').click();
    await beta.locator('#' + prefix + '-delete').click();
    await expect(beta.locator('#backdrop')).toBeHidden();
    expect(await readDocument(beta, collection + '/' + id)).toBeNull();
    await alpha.locator('#' + prefix + '-save').click();
    await expect(alpha.locator('#' + prefix + '-error')).toContainText('すでに削除');
    await expect(alpha.locator('#backdrop')).toBeVisible();
    await expect(alpha.locator('#' + prefix + '-save')).toBeEnabled();
    await expect(alpha.locator(draftField)).toHaveValue('削除後も残る架空の下書き');
    expect(await readDocument(beta, collection + '/' + id)).toBeNull();
    await expect(row(beta, id)).toHaveCount(0);
  });
}

test('simultaneous budgets for different months preserve history and legacy settings after reload', async ({ browser }) => {
  const [alpha, beta] = await pair(browser);
  // Seed an older installation through the same authenticated client SDK.
  const legacy = {
    startMonth: '2026-11', budget: 30000, leftoverMode: 'save',
    budgetHistory: { '2027-02': { budget: 66000, leftoverMode: 'carry' } }
  };
  await alpha.evaluate(data => firebase.firestore().doc('settings/main').set(data), legacy);
  await budgetDraft(alpha, MONTH, 42000, 'carry');
  await budgetDraft(beta, '2027-01', 51000, 'save');
  await Promise.all([
    alpha.locator('#btn-save-settings').click(), beta.locator('#btn-save-settings').click()
  ]);
  await Promise.all([savedBudget(alpha), savedBudget(beta)]);

  const expected = {
    ...legacy,
    budgetHistory: {
      ...legacy.budgetHistory,
      '2026-12': { budget: 42000, leftoverMode: 'carry' },
      '2027-01': { budget: 51000, leftoverMode: 'save' }
    }
  };
  expect(await readDocument(alpha, 'settings/main')).toEqual(expected);
  expect(await readDocument(beta, 'settings/main')).toEqual(expected);
  for (const [page, month, amount, mode] of [
    [alpha, MONTH, '42000', 'carry'], [beta, '2027-01', '51000', 'save']
  ]) {
    await restartApp(page);
    await chooseMonth(page, month);
    await tab(page, 'settings');
    await expect(page.locator('#set-budget')).toHaveValue(amount);
    await expect(page.locator('[data-mode="' + mode + '"]')).toHaveAttribute('aria-pressed', 'true');
    await chooseMonth(page, '2026-11');
    await expect(page.locator('#set-budget')).toHaveValue('30000');
    await chooseMonth(page, '2027-02');
    await expect(page.locator('#set-budget')).toHaveValue('66000');
  }
});

test('simultaneous changes to one monthly budget converge to an intact policy', async ({ browser }) => {
  const [alpha, beta] = await pair(browser);
  const first = { budget: 24000, leftoverMode: 'carry' };
  const second = { budget: 36000, leftoverMode: 'save' };
  await budgetDraft(alpha, MONTH, first.budget, first.leftoverMode);
  await budgetDraft(beta, MONTH, second.budget, second.leftoverMode);
  await Promise.all([
    alpha.locator('#btn-save-settings').click(), beta.locator('#btn-save-settings').click()
  ]);
  await Promise.all([savedBudget(alpha), savedBudget(beta)]);
  const server = await readDocument(alpha, 'settings/main');
  const winner = server.budgetHistory[MONTH];
  expect([first, second]).toContainEqual(winner);
  for (const page of [alpha, beta]) {
    await expect.poll(() => page.evaluate(month => state.budgetPolicies.find(policy => policy.month === month), MONTH))
      .toEqual({ month: MONTH, ...winner });
    await expect(page.locator('#b-goal')).toContainText(winner.budget.toLocaleString('en-US'));
  }
});

test('an offline expense stays pending, then uploads once and receives the other account’s plan', async ({ browser }) => {
  const [alpha, beta] = await pair(browser);
  await alpha.evaluate(() => firebase.firestore().disableNetwork());
  try {
    await expenseDraft(alpha, 975, '架空のオフライン支出');
    await alpha.locator('#f-save').click();
    await expect(alpha.locator('#f-save')).toBeDisabled();
    await expect(alpha.locator('#f-error')).toContainText('保存中');
    await expect(alpha.locator('#backdrop')).toBeVisible();
    expect(await readCollection(beta, 'expenses')).toEqual([]);

    const remoteId = await addPlan(beta, '架空の再接続待ち予定');
    expect(await alpha.evaluate(() => state.plans.length)).toBe(0);
    await alpha.evaluate(() => firebase.firestore().enableNetwork());
    await expect(alpha.locator('#backdrop')).toBeHidden();
    await tab(beta, 'expenses');
    await expect(beta.locator('#expense-list [data-expense]')).toHaveCount(1);
    await expect(beta.locator('#expense-list')).toContainText('架空のオフライン支出');
    const records = await readCollection(beta, 'expenses');
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ amount: 975, memo: '架空のオフライン支出' });
    await tab(alpha, 'plans');
    await expect(planRow(alpha, remoteId)).toContainText('架空の再接続待ち予定');

    await restartApp(alpha);
    await chooseMonth(alpha, MONTH);
    await expect(expenseRow(alpha, records[0].id)).toBeVisible();
  } finally {
    await alpha.evaluate(() => firebase.firestore().enableNetwork());
  }
});

test('an offline plan stays pending and reconnects with the other account’s expense', async ({ browser }) => {
  const [alpha, beta] = await pair(browser);
  await alpha.evaluate(() => firebase.firestore().disableNetwork());
  try {
    await planDraft(alpha, '架空のオフライン予定');
    await alpha.locator('#p-save').click();
    await expect(alpha.locator('#p-save')).toBeDisabled();
    await expect(alpha.locator('#p-error')).toContainText('保存中');
    await expect(alpha.locator('#backdrop')).toBeVisible();
    expect(await readCollection(beta, 'plans')).toEqual([]);

    const remoteId = await addExpense(beta, 860, '架空の再接続待ち支出');
    expect(await alpha.evaluate(() => state.expenses.length)).toBe(0);
    await alpha.evaluate(() => firebase.firestore().enableNetwork());
    await expect(alpha.locator('#backdrop')).toBeHidden();
    await tab(beta, 'plans');
    await expect(beta.locator('#plan-list [data-plan]')).toHaveCount(1);
    await expect(beta.locator('#plan-list')).toContainText('架空のオフライン予定');
    expect(await readCollection(beta, 'plans')).toHaveLength(1);
    await tab(alpha, 'expenses');
    await expect(expenseRow(alpha, remoteId)).toContainText('架空の再接続待ち支出');
  } finally {
    await alpha.evaluate(() => firebase.firestore().enableNetwork());
  }
});

test('an offline budget reports success only after reconnecting and preserves another month’s update', async ({ browser }) => {
  const [alpha, beta] = await pair(browser);
  await budgetDraft(alpha, MONTH, 48000, 'save');
  await alpha.evaluate(() => firebase.firestore().disableNetwork());
  try {
    await alpha.locator('#btn-save-settings').click();
    await expect(alpha.locator('#btn-save-settings')).toBeDisabled();
    await expect(alpha.locator('#settings-saved')).toContainText('保存中');
    await expect(alpha.locator('#settings-saved')).not.toContainText('保存しました');
    expect(await readDocument(beta, 'settings/main')).toBeNull();

    await budgetDraft(beta, '2027-01', 55000, 'carry');
    await beta.locator('#btn-save-settings').click();
    await savedBudget(beta);
    expect(await readDocument(beta, 'settings/main')).toEqual({
      budgetHistory: { '2027-01': { budget: 55000, leftoverMode: 'carry' } }
    });
    await expect(alpha.locator('#settings-saved')).toContainText('保存中');
    await alpha.evaluate(() => firebase.firestore().enableNetwork());
    await savedBudget(alpha);
    const expected = {
      budgetHistory: {
        '2026-12': { budget: 48000, leftoverMode: 'save' },
        '2027-01': { budget: 55000, leftoverMode: 'carry' }
      }
    };
    expect(await readDocument(beta, 'settings/main')).toEqual(expected);
    await restartApp(alpha);
    await chooseMonth(alpha, MONTH);
    await tab(alpha, 'settings');
    await expect(alpha.locator('#set-budget')).toHaveValue('48000');
    await chooseMonth(alpha, '2027-01');
    await expect(alpha.locator('#set-budget')).toHaveValue('55000');
  } finally {
    await alpha.evaluate(() => firebase.firestore().enableNetwork());
  }
});
