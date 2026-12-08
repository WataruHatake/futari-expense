'use strict';

const assert = require('node:assert/strict');
const { resolveObjectURL } = require('node:buffer');
const test = require('node:test');
const { startApp } = require('./helpers/app.cjs');

// Capture the actual Blob passed to the download link without writing a file.
function captureDownloads(app) {
  const files = [];
  app.evaluate('window').Blob = Blob;
  app.document.body.appendChild = () => {};
  app.document.createElement = tag => {
    assert.equal(tag, 'a');
    return {
      click() {
        files.push({ name: this.download, blob: resolveObjectURL(this.href) });
        URL.revokeObjectURL(this.href);
      },
      remove() {}
    };
  };
  return files;
}

test('設定から全期間の実支出・予定・予算履歴を分析用JSONに出力する', async () => {
  const memo = '夕食「ふたり」\n予約名 "A"';
  const app = await startApp({
    user: { uid: 'private-uid', email: 'personal@example.test' },
    records: {
      expenses: {
        lunch: { date: '2026-11-20', amount: 1001, category: 'food', payer: 'split', memo },
        train: { date: '2026-12-01', amount: 1800, category: 'transport', payer: 'yuna', title: '電車', memo: '往復分' }
      },
      plans: {
        trip: { date: '2026-12-31', endDate: '2027-01-02', title: '温泉旅行', who: 'both', plannedBudget: 35000 },
        legacy: { date: '2026-10-10', title: '散歩', who: 'wataru' },
        free: { date: '2027-04-04', title: '花見', who: 'both', plannedBudget: 0 }
      },
      settings: { main: {
        budget: 30000, leftoverMode: 'save', startMonth: '2026-11',
        budgetHistory: { '2027-01': { budget: 60000, leftoverMode: 'carry', ratio: { wataru: 2, yuna: 1 } } }
      } }
    }
  });
  const files = captureDownloads(app);
  app.tab('plans');
  app.document.querySelector('[data-filter="wataru"]').click();
  app.tab('settings');
  app.input('set-budget', '99999');
  assert.ok(app.visible('export-json'));
  app.byId('export-json').click();

  assert.equal(files.length, 1);
  assert.match(files[0].name, /\.json$/i);
  assert.match(files[0].blob.type, /^application\/json/);
  const text = await files[0].blob.text();
  const data = JSON.parse(text);
  assert.equal(data.schemaVersion, 2);
  assert.equal(data.source, 'shared');
  assert.equal(data.currency, 'JPY');
  assert.equal(data.expenses.length, 2);
  assert.equal(data.expenses.reduce((sum, e) => sum + e.amount, 0), 2801);
  const lunch = data.expenses.find(e => e.id === 'lunch');
  assert.equal(lunch.title, memo);
  assert.equal(lunch.memo, '');
  assert.equal(lunch.category, '食事');
  assert.deepEqual(lunch.paidBy, { wataru: 501, yuna: 500 });
  const train = data.expenses.find(e => e.id === 'train');
  assert.equal(train.title, '電車');
  assert.equal(train.memo, '往復分');
  assert.equal(data.plans.length, 3);
  const plans = Object.fromEntries(data.plans.map(p => [p.id, p]));
  assert.equal(plans.trip.startDate, '2026-12-31');
  assert.equal(plans.trip.endDate, '2027-01-02');
  assert.equal(plans.trip.plannedBudget, 35000);
  assert.equal(plans.trip.who, 'ふたり');
  assert.equal(plans.legacy.startDate, plans.legacy.endDate);
  assert.equal(plans.legacy.plannedBudget, null);
  assert.equal(plans.free.plannedBudget, 0);
  assert.deepEqual(data.budgetPolicies.map(p => [p.effectiveFrom, p.monthlyBudget, p.leftoverMode, p.contributionRatio]), [
    ['2026-11', 30000, 'save', { wataru: 1, yuna: 1 }],
    ['2027-01', 60000, 'carry', { wataru: 2, yuna: 1 }]
  ]);
  assert.doesNotMatch(text, /personal@example\.test|private-uid/);
  assert.equal(app.control.writes.length, 0);
});

test('ログアウト後や別アカウントの読み込み中に以前のデータを出力しない', async () => {
  const app = await startApp({ records: {
    plans: { private: { date: '2026-12-07', title: '旧アカウントの予定', who: 'both' } }
  } });
  const files = captureDownloads(app);
  app.tab('settings');
  app.byId('btn-logout').click();
  await app.settle();
  app.byId('export-json').click();
  app.control.cachedSnapshots = true;
  app.control.switchUser({ uid: 'beta' });
  await app.settle();
  app.byId('export-json').click();
  assert.equal(files.length, 0);

  app.control.records.plans.clear();
  app.control.cachedSnapshots = false;
  for (const name of ['expenses', 'plans', 'settings']) app.control.notify(name);
  app.tab('settings');
  app.byId('export-json').click();
  assert.equal(files.length, 1);
  assert.deepEqual(JSON.parse(await files[0].blob.text()).plans, []);
});

test('保存中の予算は完了後にダウンロードへ反映する', async () => {
  const app = await startApp();
  const files = captureDownloads(app);
  app.tab('settings');
  const write = app.control.holdNextWrite();
  app.input('set-budget', '27000');
  app.byId('btn-save-settings').click();
  app.byId('export-json').click();
  assert.equal(files.length, 0);
  write.release();
  await app.settle();
  app.byId('export-json').click();
  assert.equal(files.length, 1);
  assert.equal(JSON.parse(await files[0].blob.text()).budgetPolicies[0].monthlyBudget, 27000);
});

test('同じアカウントで表示できる記録はオフラインでも書き出せる', async () => {
  const app = await startApp({ records: {
    expenses: { snack: { date: '2026-12-06', amount: 120, payer: 'yuna', category: 'food' } }
  } });
  const files = captureDownloads(app);
  app.control.cachedSnapshots = true;
  for (const name of ['expenses', 'plans', 'settings']) app.control.notify(name);
  app.tab('settings');
  app.byId('export-json').click();
  assert.equal(files.length, 1);
  const { expenses } = JSON.parse(await files[0].blob.text());
  assert.deepEqual(expenses.map(e => [e.id, e.amount]), [['snack', 120]]);
});
