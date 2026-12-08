'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers/app.cjs');

function openExpense(app, amount, memo = '') {
  app.tab('expenses');
  app.byId('fab').click();
  app.input('f-amount', amount);
  app.input('f-memo', memo);
}

test('failed expense keeps the draft; retry of a slow write saves once', async () => {
  const app = await startApp();
  openExpense(app, '780', '夕食');
  app.input('f-title', '買い物');
  app.control.failNextWrite();
  app.byId('f-save').click();
  await app.settle();

  assert.ok(app.visible('backdrop'));
  assert.equal(app.byId('f-title').value, '買い物');
  assert.equal(app.byId('f-memo').value, '夕食');
  assert.equal(app.byId('f-amount').value, '780');
  assert.match(app.byId('f-error').textContent, /権限/);
  assert.equal(app.control.records.expenses.size, 0);

  const pending = app.control.holdNextWrite();
  app.byId('f-save').click();
  assert.ok(app.byId('f-save').disabled);
  assert.match(app.byId('f-error').textContent, /中/);
  app.byId('f-save').click();
  assert.equal(app.control.writes.length, 2);
  assert.ok(app.visible('backdrop'));

  pending.release();
  await app.settle();
  assert.equal(app.visible('backdrop'), false);
  const [expense] = app.control.records.expenses.values();
  assert.equal(expense.amount, 780);
  assert.equal(expense.title, '買い物');
  assert.equal(expense.memo, '夕食');
});

test('支出の旧メモをタイトルに引き継ぎ、新しいメモと分けて表示・保存する', async () => {
  const oldMemo = '買い出し\n明細';
  const app = await startApp({ records: { expenses: {
    old: { date: '2026-12-06', category: 'food', amount: 800, payer: 'wataru', memo: oldMemo }
  } } });
  const list = () => app.byId('expense-list').innerHTML;
  const row = () => app.document.querySelector('[data-expense="old"]');
  assert.match(list(), /class="row-title">買い出し\n明細/);
  assert.equal(list().match(/買い出し/g).length, 1);
  assert.equal(row().querySelector('.expense-memo'), null);
  assert.equal(app.control.writes.length, 0);

  row().click();
  assert.equal(app.byId('f-title').value, '買い出し 明細');
  assert.equal(app.byId('f-memo').value, '');
  app.input('f-memo', '立替\n領収書あり');
  app.byId('f-save').click();
  await app.settle();
  const saved = app.control.records.expenses.get('old');
  assert.equal(saved.title, oldMemo);
  assert.equal(saved.memo, '立替\n領収書あり');
  assert.match(list(), /class="row-sub expense-memo">立替\n領収書あり/);

  row().click();
  assert.equal(app.byId('f-memo').value, saved.memo);
  app.input('f-title', '');
  app.byId('f-save').click();
  await app.settle();
  assert.match(list(), /class="row-title">食事<\/span><span class="row-sub">わたる/);
  assert.match(list(), /expense-memo">立替\n領収書あり/);
});

test('completing an earlier write keeps the newly opened expense form', async () => {
  const app = await startApp();
  openExpense(app, '100', 'first');
  const pending = app.control.holdNextWrite();
  app.byId('f-save').click();
  app.byId('f-cancel').click();
  openExpense(app, '200', 'second');
  pending.release();
  await app.settle();
  assert.ok(app.visible('backdrop'));
  assert.equal(app.byId('f-memo').value, 'second');
  assert.equal(app.byId('f-amount').value, '200');
  assert.equal(app.control.records.expenses.size, 1);
});

test('updating an expense removed on another client reports a conflict and leaves it deleted', async () => {
  const app = await startApp();
  openExpense(app, '100', 'first');
  app.byId('f-save').click();
  await app.settle();
  const [id] = app.control.records.expenses.keys();
  app.document.querySelector('[data-expense="' + id + '"]').click();
  app.control.records.expenses.delete(id);
  app.control.notify('expenses');
  app.input('f-amount', '200');
  app.byId('f-save').click();
  await app.settle();
  assert.equal(app.control.records.expenses.size, 0);
  assert.ok(app.visible('backdrop'));
  assert.match(app.byId('f-error').textContent, /削除/);
});

test('plans can be added, edited, and deleted; a rejected delete can be retried', async () => {
  const app = await startApp();
  app.tab('plans');
  app.byId('fab').click();
  app.input('p-title', '夕食');
  app.byId('p-save').click();
  await app.settle();
  const [id] = app.control.records.plans.keys();
  const row = () => app.document.querySelector('[data-plan="' + id + '"]');
  row().click();
  app.input('p-title', '昼食');
  app.byId('p-save').click();
  await app.settle();
  assert.equal(app.control.records.plans.get(id).title, '昼食');
  row().click();
  app.byId('p-delete').click();
  assert.equal(app.control.records.plans.size, 1);
  app.control.failNextWrite();
  app.byId('p-delete').click();
  await app.settle();
  assert.equal(app.control.records.plans.size, 1);
  assert.match(app.byId('p-error').textContent, /権限/);
  app.byId('p-delete').click();
  await app.settle();
  assert.equal(app.control.records.plans.size, 0);
  assert.equal(app.visible('backdrop'), false);
});

test('budget reports success only after the write resolves and preserves the amount after rejection', async () => {
  const app = await startApp();
  app.tab('settings');
  app.input('set-budget', '7000');
  app.control.failNextWrite();
  app.byId('btn-save-settings').click();
  await app.settle();

  assert.equal(app.byId('set-budget').value, '7000');
  assert.match(app.byId('settings-saved').textContent, /権限/);
  assert.equal(app.control.records.settings.size, 0);

  const pending = app.control.holdNextWrite();
  app.byId('btn-save-settings').click();
  assert.doesNotMatch(app.byId('settings-saved').textContent, /保存しました/);
  app.byId('btn-save-settings').click();
  assert.equal(app.control.writes.length, 2);
  pending.release();
  await app.settle();
  assert.match(app.byId('settings-saved').textContent, /保存しました/);
  assert.equal(app.control.records.settings.get('main').budgetHistory['2026-12'].budget, 7000);
});

test('a future budget edit preserves both legacy savings and another effective month', async () => {
  const app = await startApp({ records: {
    expenses: { lunch: { amount: 20000, date: '2026-11-02', category: 'food', payer: 'wataru' } },
    settings: { main: { startMonth: '2026-11', budget: 30000, leftoverMode: 'save',
      budgetHistory: { '2027-01': { budget: 19000, leftoverMode: 'carry' } } } }
  } });
  app.tab('settings');
  assert.match(app.byId('set-savings').textContent, /10,000/);
  app.input('set-budget', '40000');
  app.byId('btn-save-settings').click();
  await app.settle();

  assert.match(app.byId('set-savings').textContent, /10,000/);
  const doc = app.control.records.settings.get('main');
  assert.equal(doc.budget, 30000);
  assert.equal(doc.budgetHistory['2026-12'].budget, 40000);
  assert.equal(doc.budgetHistory['2027-01'].budget, 19000);
});

test('shared expense snapshots preserve an unsaved budget draft and mode', async () => {
  const app = await startApp();
  app.tab('settings');
  app.input('set-budget', '45000');
  app.document.querySelector('[data-mode="save"]').click();
  app.control.notify('expenses');
  assert.equal(app.byId('set-budget').value, '45000');
  assert.ok(app.document.querySelector('[data-mode="save"]').classList.contains('active'));
});

test('initial read permission failure shows a visible error with a working retry', async () => {
  const app = await startApp({ rejectInitialReads: true });
  assert.ok(app.visible('screen-load-error'));
  assert.equal(app.visible('screen-app'), false);
  assert.equal(app.visible('screen-loading'), false);
  assert.match(app.byId('load-error-message').textContent, /権限/);
  app.control.rejectInitialReads = false;
  app.byId('btn-retry-load').click();
  await app.settle();
  assert.ok(app.visible('screen-app'));
  assert.equal(app.visible('screen-load-error'), false);
});

test('permission denied after initial snapshots also hides shared records and an open form', async () => {
  const app = await startApp({ records: {
    expenses: { lunch: { amount: 500, date: '2026-12-06', category: 'food', payer: 'wataru', memo: 'private' } }
  } });
  app.document.querySelector('[data-expense="lunch"]').click();
  assert.ok(app.visible('backdrop'));
  app.control.revokeReadPermission('expenses');
  await app.settle();
  assert.equal(app.visible('screen-app'), false);
  assert.equal(app.visible('backdrop'), false);
  assert.ok(app.visible('screen-load-error'));
  assert.ok(app.visible('btn-switch-account'));
  app.byId('btn-switch-account').click();
  await app.settle();
  assert.ok(app.visible('screen-login'));
});

test('after access denial, retry waits for server snapshots of every shared source', async () => {
  const app = await startApp({ rejectInitialReads: true });
  app.control.rejectInitialReads = false;
  app.control.cachedSnapshots = true;
  app.byId('btn-retry-load').click();
  await app.settle();
  assert.equal(app.visible('screen-app'), false);
  app.control.cachedSnapshots = false;
  app.control.notify('expenses');
  app.control.notify('settings');
  assert.equal(app.visible('screen-app'), false);
  app.control.notify('plans');
  assert.ok(app.visible('screen-app'));
});

test('signing out and switching accounts keeps cached records hidden until all server snapshots arrive', async () => {
  const app = await startApp({ records: {
    expenses: { old: { amount: 500, date: '2026-12-06', category: 'food', payer: 'wataru', memo: 'old account' } }
  } });
  assert.ok(app.visible('screen-app'));
  assert.ok(app.document.querySelector('[data-expense="old"]'));
  app.tab('settings');
  app.byId('btn-logout').click();
  await app.settle();
  assert.ok(app.visible('screen-login'));

  app.control.cachedSnapshots = true;
  app.control.switchUser({ uid: 'beta' });
  await app.settle();
  assert.equal(app.visible('screen-app'), false);
  app.control.cachedSnapshots = false;
  app.control.records.expenses.delete('old');
  app.control.notify('expenses');
  app.control.notify('plans');
  assert.equal(app.visible('screen-app'), false);
  app.control.notify('settings');
  assert.ok(app.visible('screen-app'));
  assert.equal(app.document.querySelector('[data-expense="old"]'), null);
});

test('a rejected account can return to login from the initial error screen', async () => {
  const app = await startApp({ rejectInitialReads: true });
  app.byId('btn-switch-account').click();
  await app.settle();
  assert.ok(app.visible('screen-login'));
  assert.equal(app.visible('screen-load-error'), false);
});

test('success from an earlier account does not close the current account’s form', async () => {
  const app = await startApp();
  openExpense(app, '1200', 'first');
  const pending = app.control.holdNextWrite();
  app.byId('f-save').click();
  app.control.switchUser({ uid: 'beta' });
  await app.settle();
  openExpense(app, '3400', 'second');
  pending.release();
  await app.settle();
  assert.ok(app.visible('backdrop'));
  assert.equal(app.byId('f-memo').value, 'second');
});
