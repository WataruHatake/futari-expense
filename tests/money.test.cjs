const assert = require('node:assert/strict');
const { test } = require('node:test');
const { startApp } = require('./helpers/app.cjs');

test('金額は半角数字のまま読み取り、符号・小数・指数・範囲外の値は拒否する', async () => {
  const app = await startApp();
  for (const input of ['', ' ', '-500', '+500', '12.5', '1e3', '1,000', '１２', '5\n', '9007199254740992']) {
    assert.equal(app.evaluate('parseWholeNumber(' + JSON.stringify(input) + ', 0)'), null, input);
  }
  assert.equal(app.evaluate("parseWholeNumber('00015', 1)"), 15);
  assert.equal(app.evaluate("parseWholeNumber('0', 1)"), null);
  assert.equal(app.evaluate("parseWholeNumber('0', 0)"), 0);
  assert.equal(app.evaluate("parseWholeNumber('100', 0, 100)"), 100);
  assert.equal(app.evaluate("parseWholeNumber('101', 0, 100)"), null);
  assert.equal(app.evaluate("parseWholeNumber('9007199254740991', 1)"), Number.MAX_SAFE_INTEGER);
});

test('均等割りの端数はわたるに割り当て、旧形式も同じ規則で計算する', async () => {
  const app = await startApp();
  for (const mode of [{}, { splitMode: 'equal' }]) {
    for (const [amount, first] of [[1, 1], [1000, 500], [1001, 501], [Number.MAX_SAFE_INTEGER, 4503599627370496]]) {
      const expense = { payer: 'split', amount, ...mode };
      const burden = app.evaluate('burdenOf(' + JSON.stringify(expense) + ')');
      assert.equal(burden.wataru, first);
      assert.equal(burden.yuna, amount - first);
    }
  }
});

test('割合指定は端数と安全な整数の上限付近でも正確な負担額を返す', async () => {
  const app = await startApp();
  const amounts = [0, 1, 5, 101, 1001, Number.MAX_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER];
  for (const amount of amounts) {
    for (let percent = 0; percent <= 100; percent++) {
      const expense = { payer: 'split', amount, splitMode: 'percent', splitPctWataru: percent };
      const burden = app.evaluate('burdenOf(' + JSON.stringify(expense) + ')');
      const expected = Number((BigInt(amount) * BigInt(percent) + 50n) / 100n);
      assert.equal(burden.wataru, expected);
      assert.equal(burden.yuna, amount - expected);
    }
  }
});

test('従来の個人払いと金額指定は元の負担額を維持する', async () => {
  const app = await startApp();
  for (const [expense, first] of [
    [{ payer: 'wataru' }, 550],
    [{ payer: 'yuna' }, 0],
    [{ payer: 'split', splitMode: 'amount', splitAmtWataru: 200, splitAmtYuna: 350 }, 200],
    [{ payer: 'split', splitMode: 'amount', splitAmtWataru: 0 }, 0]
  ]) {
    const burden = app.evaluate('burdenOf(' + JSON.stringify({ amount: 550, ...expense }) + ')');
    assert.equal(burden.wataru, first);
    assert.equal(burden.yuna, 550 - first);
  }
});

test('均等割りで生じた1円差は次回の支出をゆなが1円分負担すると解消する', async () => {
  const app = await startApp();
  app.evaluate("state.expenses=[{date:state.viewMonth+'-07',amount:1001,payer:'split',category:'food'}]; renderAnalysis()");
  const html = app.byId('burden-area').innerHTML;
  assert.match(html, /¥501/);
  assert.match(html, /¥500/);
  const guidance = html.replace(/<[^>]+>/g, '');
  assert.match(guidance, /ゆなが今後の支出をあと1円分負担すると、目標比になります/);
  assert.doesNotMatch(guidance, /精算|送金/);
});

test('割合・負担額の入力エラーでは下書きを保ち、有効な値だけを補完する', async () => {
  const app = await startApp();
  app.byId('fab').click();
  app.input('f-amount', '1001');
  function pick(group, value) {
    const buttons = app.byId(group).querySelectorAll('[data-pick]');
    Array.from(buttons).find(button => button.getAttribute('data-pick') === value).click();
  }
  pick('f-payers', 'split');
  pick('f-splitmodes', 'percent');
  app.input('f-pct-w', '60');
  assert.equal(String(app.byId('f-pct-y').value), '40');
  app.input('f-pct-w', '10.5');
  assert.equal(app.byId('f-pct-w').value, '10.5');
  assert.equal(String(app.byId('f-pct-y').value), '40');
  app.byId('f-save').click();
  assert.equal(app.visible('backdrop'), true);
  assert.match(app.byId('f-error').textContent, /割合/);
  assert.equal(app.control.records.expenses.size, 0);

  pick('f-splitmodes', 'amount');
  app.input('f-amt-w', '0');
  assert.equal(String(app.byId('f-amt-y').value), '1001');
  app.input('f-amt-y', '-1');
  app.byId('f-save').click();
  assert.equal(app.visible('backdrop'), true);
  assert.match(app.byId('f-error').textContent, /負担額/);
  assert.equal(app.control.records.expenses.size, 0);

  app.input('f-amt-y', '501');
  app.byId('f-save').click();
  await app.settle();
  const [saved] = app.control.records.expenses.values();
  assert.equal(saved.splitAmtWataru, 500);
  assert.equal(saved.splitAmtYuna, 501);
});
