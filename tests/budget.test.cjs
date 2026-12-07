const assert = require('node:assert/strict');
const { test } = require('node:test');
const { startApp } = require('./helpers/app.cjs');

const legacy = { budget: 30000, leftoverMode: 'save', startMonth: '2026-11' };
const expenses = { a: { date: '2026-11-10', amount: 20000, payer: 'wataru', category: 'food' } };

test('過去の貯金を保持し、旧形式の予算と新しい月別設定を読み書きする', async () => {
  const app = await startApp({ records: { settings: { main: legacy }, expenses } });
  app.tab('settings');
  assert.equal(app.byId('set-savings').textContent, '¥10,000');
  assert.equal(app.byId('set-budget').value, '30000');
  app.input('set-budget', '40000');
  app.byId('btn-save-settings').click();
  await app.settle();
  const saved = app.control.records.settings.get('main');
  assert.equal(saved.budget, 30000);
  assert.equal(saved.budgetHistory['2026-12'].budget, 40000);
  assert.equal(app.byId('set-savings').textContent, '¥10,000');
  app.byId('prev-month').click();
  assert.equal(app.byId('set-budget').value, '30000');
  assert.equal(app.byId('b-goal').textContent, '¥30,000');
  app.byId('next-month').click();
  assert.equal(app.byId('b-goal').textContent, '¥40,000');
});

test('前月の繰越は翌月の方式を変更しても引き継ぎ、確定した貯金を保持する', async () => {
  const app = await startApp({ records: { settings: { main: { budgetHistory: {
    '2026-09': { budget: 30000, leftoverMode: 'carry' },
    '2026-10': { budget: 40000, leftoverMode: 'save' },
    '2026-11': { budget: 10000, leftoverMode: 'carry' }
  } } }, expenses: {
    a: { date: '2026-09-10', amount: 20000, payer: 'wataru', category: 'food' },
    b: { date: '2026-10-10', amount: 35000, payer: 'wataru', category: 'food' },
    c: { date: '2026-11-10', amount: 11000, payer: 'wataru', category: 'food' }
  } } });
  assert.equal(app.byId('set-savings').textContent, '¥15,000');
  assert.equal(app.byId('b-goal').textContent, '¥10,000');
  app.byId('prev-month').click();
  app.byId('prev-month').click();
  assert.equal(app.byId('b-goal').textContent, '¥50,000');
  assert.match(app.byId('budget-carry').textContent, /10,000/);
});

test('未来の月から設定した予算はその前月に適用しない', async () => {
  const app = await startApp();
  app.byId('next-month').click();
  app.tab('settings');
  app.input('set-budget', '20000');
  app.byId('btn-save-settings').click();
  await app.settle();
  app.byId('prev-month').click();
  assert.equal(app.visible('budget-unset'), true);
  assert.match(app.byId('budget-unset-message').textContent, /設定すると/);
  assert.equal(app.byId('set-start').textContent, '2027年1月');
  assert.equal(app.byId('set-savings').textContent, '¥0');
  app.byId('next-month').click();
  assert.equal(app.byId('b-goal').textContent, '¥20,000');
});

test('編集途中の予算と、別の月に同時に書かれた変更をそれぞれ保持する', async () => {
  const app = await startApp({ records: { settings: { main: legacy }, expenses } });
  app.tab('settings');
  app.input('set-budget', '42000');
  app.document.querySelector('[data-mode="carry"]').click();
  const otherPolicy = { budget: 45000, leftoverMode: 'save' };
  app.control.records.settings.set('main', { ...legacy, budgetHistory: { '2027-01': otherPolicy } });
  app.control.notify('settings');
  app.control.notify('expenses');
  assert.equal(app.byId('set-budget').value, '42000');
  assert.equal(app.document.querySelector('[data-mode="carry"]').getAttribute('aria-pressed'), 'true');
  app.byId('btn-save-settings').click();
  await app.settle();
  const history = app.control.records.settings.get('main').budgetHistory;
  assert.deepEqual(history['2027-01'], otherPolicy);
  assert.deepEqual(history['2026-12'], { budget: 42000, leftoverMode: 'carry', ratio: { wataru: 1, yuna: 1 } });
});

test('当月の未確定残額を未来月へ二重に繰り越さない', async () => {
  const app = await startApp({ records: { settings: { main: { ...legacy, leftoverMode: 'carry' } }, expenses } });
  assert.equal(app.byId('b-goal').textContent, '¥40,000');
  app.byId('next-month').click();
  assert.equal(app.byId('b-goal').textContent, '¥30,000');
});

test('集計開始月がない旧設定は従来どおり最初の支出月から集計する', async () => {
  const app = await startApp({ records: { settings: { main: { budget: 30000, leftoverMode: 'save' } }, expenses } });
  assert.equal(app.byId('set-start').textContent, '2026年11月');
  assert.equal(app.byId('set-savings').textContent, '¥10,000');
});

test('不正な予算は保存せず、ゼロ円への変更はその月から有効にする', async () => {
  const app = await startApp({ records: { settings: { main: legacy }, expenses } });
  app.tab('settings');
  for (const value of ['', '-500', '12.5', '9007199254740992']) {
    app.input('set-budget', value);
    app.byId('btn-save-settings').click();
    assert.match(app.byId('settings-saved').textContent, /整数/);
  }
  assert.equal(app.control.writes.length, 0);
  app.input('set-budget', '0');
  app.byId('btn-save-settings').click();
  await app.settle();
  assert.equal(app.visible('budget-unset'), true);
  assert.match(app.byId('budget-unset-message').textContent, /0円/);
  assert.equal(app.byId('set-savings').textContent, '¥10,000');
});
