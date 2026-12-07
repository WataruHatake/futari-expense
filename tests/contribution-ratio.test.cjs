const assert = require('node:assert/strict');
const { test } = require('node:test');
const { startApp } = require('./helpers/app.cjs');

function ratioFields(app) {
  return [app.byId('set-ratio-wataru').value, app.byId('set-ratio-yuna').value];
}

test('比率のない旧予算と不正な保存済み比率は均等負担として開く', async () => {
  for (const ratio of [undefined, null, { wataru: 0, yuna: 0 }, { wataru: -1, yuna: 2 }, { wataru: 1 }]) {
    const policy = { budget: 501, leftoverMode: 'save' };
    const main = ratio === undefined
      ? { ...policy, startMonth: '2026-12' }
      : { budgetHistory: { '2026-12': { ...policy, ratio } } };
    const app = await startApp({ records: { settings: { main } } });
    app.tab('settings');
    assert.deepEqual(ratioFields(app), ['1', '1']);
    assert.match(app.byId('budget-contributions').textContent, /わたる[^¥]*¥251.*ゆな[^¥]*¥250/);
    assert.equal(app.control.writes.length, 0);
  }
});

test('比率の下書きは同期通知で失われず、保存すると適用月以降の元予算を配分する', async () => {
  const november = { budget: 6000, leftoverMode: 'carry', ratio: { wataru: 1, yuna: 1 } };
  const january = { budget: 999, leftoverMode: 'save', ratio: { wataru: 0, yuna: 7 } };
  const app = await startApp({ records: {
    settings: { main: { budgetHistory: { '2026-11': november, '2027-01': january } } },
    expenses: { dinner: { date: '2026-11-06', amount: 5000, category: 'food', payer: 'yuna' } }
  } });
  app.tab('settings');
  app.input('set-budget', '10000');
  app.input('set-ratio-wataru', '2');
  app.control.notify('expenses');
  app.control.notify('settings');
  assert.deepEqual(ratioFields(app), ['2', '1']);
  assert.match(app.byId('set-ratio-preview').textContent, /¥6,667.*¥3,333/);
  const save = app.byId('btn-save-settings');
  app.control.failNextWrite();
  save.click();
  await app.settle();
  assert.deepEqual(ratioFields(app), ['2', '1']);
  assert.equal(app.control.records.settings.get('main').budgetHistory['2026-12'], undefined);
  save.click();
  await app.settle();

  const history = app.control.records.settings.get('main').budgetHistory;
  assert.deepEqual(history['2026-12'].ratio, { wataru: 2, yuna: 1 });
  assert.deepEqual(history['2026-11'], november);
  assert.deepEqual(history['2027-01'], january);
  assert.equal(app.byId('b-goal').textContent, '¥11,000');
  assert.match(app.byId('budget-contributions').textContent, /わたる[^¥]*¥6,667.*ゆな[^¥]*¥3,333/);
  app.byId('prev-month').click();
  assert.deepEqual(ratioFields(app), ['1', '1']);
  app.byId('next-month').click();
  assert.deepEqual(ratioFields(app), ['2', '1']);
  app.byId('next-month').click();
  app.byId('next-month').click();
  assert.deepEqual(ratioFields(app), ['0', '7']);
  assert.match(app.byId('budget-contributions').textContent, /わたる[^¥]*¥0.*ゆな[^¥]*¥999/);
});

test('不正な比率での保存を防ぎ、一方だけが負担する予算を保存できる', async () => {
  const app = await startApp();
  app.tab('settings');
  app.input('set-budget', '3000');
  for (const [wataru, yuna] of [['0', '0'], ['', '1'], ['1', '-1'], ['1.5', '2'], ['9007199254740992', '1']]) {
    app.input('set-ratio-wataru', wataru);
    app.input('set-ratio-yuna', yuna);
    app.byId('btn-save-settings').click();
    assert.equal(app.control.writes.length, 0);
  }
  app.input('set-ratio-wataru', '1');
  app.input('set-ratio-yuna', '0');
  app.byId('btn-save-settings').click();
  await app.settle();
  assert.deepEqual(app.control.records.settings.get('main').budgetHistory['2026-12'].ratio, { wataru: 1, yuna: 0 });
  assert.match(app.byId('budget-contributions').textContent, /わたる[^¥]*¥3,000.*ゆな[^¥]*¥0/);
});

test('円未満は最も近い円に丸め、ちょうど半円ならわたるに配分する', async () => {
  const app = await startApp();
  const max = Number.MAX_SAFE_INTEGER;
  for (const [amount, w, y, expected] of [
    [0, 2, 1, 0], [1, 1, 2, 0], [2, 1, 2, 1], [3, 1, 1, 2],
    [max, 0, max, 0], [max, max, 0, max], [max, max, max, 4503599627370496],
    [max, max - 1, max, 4503599627370495], [1, max - 1, max, 0]
  ]) {
    const share = app.evaluate('splitByRatio(' + amount + ', { wataru: ' + w + ', yuna: ' + y + ' })');
    assert.equal(share.wataru, expected);
    assert.equal(share.yuna, amount - expected);
  }
});

function settlementText(app) {
  const result = app.byId('burden-area').innerHTML.match(/<div class="settle">([\s\S]*?)<\/div>/);
  assert.ok(result, '対象月の精算案内が表示される');
  return result[1].replace(/<[^>]+>/g, '');
}

test('月ごとの実支出から負担目標を計算し、立替額に応じて精算の向きを入れ替える', async () => {
  const expenses = {
    nov: { date: '2026-11-10', amount: 1000, category: 'food', payer: 'yuna' },
    dec: { date: '2026-12-10', amount: 30000, category: 'food', payer: 'wataru' },
    jan: { date: '2027-01-10', amount: 1002, category: 'food', payer: 'split', splitMode: 'equal' }
  };
  const app = await startApp({ records: {
    expenses,
    settings: { main: { budgetHistory: {
      '2026-11': { budget: 80000, leftoverMode: 'carry' },
      '2026-12': { budget: 80000, leftoverMode: 'carry', ratio: { wataru: 2, yuna: 1 } },
      '2027-01': { budget: 80000, leftoverMode: 'save', ratio: { wataru: 3, yuna: 1 } }
    } } }
  } });
  app.tab('analysis');
  let text = settlementText(app);
  assert.match(text, /わたる[^¥]*¥20,000.*ゆな[^¥]*¥10,000/);
  assert.match(text, /ゆな\s*が\s*わたる\s*に\s*¥10,000/);
  app.byId('next-month').click();
  text = settlementText(app);
  assert.match(text, /わたる[^¥]*¥752.*ゆな[^¥]*¥250/);
  assert.match(text, /わたる\s*が\s*ゆな\s*に\s*¥251/);
  app.byId('prev-month').click();
  app.byId('prev-month').click();
  text = settlementText(app);
  assert.match(text, /わたる[^¥]*¥500.*ゆな[^¥]*¥500/);
  assert.match(text, /わたる\s*が\s*ゆな\s*に\s*¥500/);
  assert.deepEqual(Object.fromEntries(app.control.records.expenses), expenses);
  assert.equal(app.control.writes.length, 0);
});

test('金額指定の割り勘がその月の比率を満たせば、奇数円でも精算は不要', async () => {
  const expense = {
    date: '2026-12-09', amount: 1001, category: 'food', payer: 'split',
    splitMode: 'amount', splitAmtWataru: 667, splitAmtYuna: 334
  };
  const app = await startApp({ records: {
    expenses: { actual: expense },
    settings: { main: { budgetHistory: {
      '2026-11': { budget: 60000, leftoverMode: 'save', ratio: { wataru: 2, yuna: 1 } }
    } } }
  } });
  app.tab('analysis');
  const text = settlementText(app);
  assert.match(text, /わたる[^¥]*¥667.*ゆな[^¥]*¥334/);
  assert.match(text, /精算は不要/);
  assert.deepEqual(app.control.records.expenses.get('actual'), expense);
});
