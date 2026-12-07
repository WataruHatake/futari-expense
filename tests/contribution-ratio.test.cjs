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

function guideText(app) {
  const result = app.byId('burden-area').innerHTML.match(/<div class="contribution-guide">([\s\S]*?)<\/div>/);
  assert.ok(result, '対象月の追加負担の目安が表示される');
  const text = result[1].replace(/<[^>]+>/g, '');
  assert.doesNotMatch(text, /精算|送金/);
  return text;
}

test('選択月の実支出と負担比から、どちらが次の支出をいくら負担するか案内する', async () => {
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
  assert.match(guideText(app), /ゆなが今後の支出をあと15,000円分負担すると、目標比になります/);
  app.byId('next-month').click();
  assert.match(guideText(app), /わたるが今後の支出をあと1,002円分負担すると、目標比になります/);
  app.byId('prev-month').click();
  app.byId('prev-month').click();
  assert.match(guideText(app), /わたるが今後の支出をあと1,000円分負担すると、目標比になります/);
  assert.deepEqual(Object.fromEntries(app.control.records.expenses), expenses);
  assert.equal(app.control.writes.length, 0);
});

test('円単位の近似、完全一致、追加の支出では到達できない比率を区別する', async () => {
  const cases = [
    { w: 30001, y: 0, ratio: [2, 1], expected: /ゆなが今後の支出をあと約15,001円分負担すると、目標比に近づきます/ },
    { w: 1, y: 0, ratio: [3, 1], expected: /目標比までの追加負担は1円未満です/ },
    { w: 666, y: 333, ratio: [2, 1], expected: /現在の負担は目標比どおりです/ },
    { w: 0, y: 200, ratio: [1, 0], expected: /今後の支出だけでは目標比にできません/ },
    { w: 0, y: 200, ratio: [0, 1], expected: /現在の負担は目標比どおりです/ }
  ];
  for (const { w, y, ratio, expected } of cases) {
    const expense = {
      date: '2026-12-10', amount: w + y, category: 'food', payer: 'split',
      splitMode: 'amount', splitAmtWataru: w, splitAmtYuna: y
    };
    const app = await startApp({ records: {
      expenses: { actual: expense },
      settings: { main: { budgetHistory: {
        '2026-11': { budget: 60000, leftoverMode: 'save', ratio: { wataru: ratio[0], yuna: ratio[1] } }
      } } }
    } });
    app.tab('analysis');
    assert.match(guideText(app), expected);
    assert.deepEqual(app.control.records.expenses.get('actual'), expense);
    assert.equal(app.control.writes.length, 0);
  }
});
