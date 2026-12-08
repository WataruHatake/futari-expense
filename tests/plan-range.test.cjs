const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers/app.cjs');

test('旅行の期間と仮予算を1件の予定として保存し、支出と月の残額を維持する', async () => {
  const app = await startApp({ records: {
    expenses: { lunch: { date: '2026-12-01', amount: 1200, payer: 'wataru', category: 'food' } },
    settings: { main: { startMonth: '2026-12', budget: 60000 } }
  } });
  app.tab('plans');
  app.byId('fab').click();
  app.input('p-title', '温泉旅行');
  app.input('p-date', '2026-12-31');
  app.input('p-end-date', '2027-01-02');
  app.input('p-time', '10:30');
  app.input('p-budget', '35000');
  app.byId('p-save').click();
  await app.settle();

  const plans = app.control.records.plans;
  assert.equal(plans.size, 1);
  const [[id, trip]] = plans;
  assert.equal(trip.date, '2026-12-31');
  assert.equal(trip.endDate, '2027-01-02');
  assert.equal(trip.plannedBudget, 35000);
  assert.deepEqual(app.control.writes.map(write => write.name), ['plans']);
  assert.equal(app.byId('b-spent').textContent, '¥1,200');
  assert.equal(app.byId('b-remain').textContent, '¥58,800');
  assert.match(app.byId('plan-list').innerHTML, /2026年12月31日.*2027年1月2日/);
  assert.match(app.byId('plan-list').innerHTML, /35,000/);

  app.byId('next-month').click();
  const selector = '[data-plan="' + id + '"]';
  assert.equal(app.byId('plan-list').querySelectorAll(selector).length, 1);
  app.document.querySelector('[data-view="calendar"]').click();
  for (const [date, expected] of [
    ['2026-12-30', false], ['2026-12-31', true], ['2027-01-01', true],
    ['2027-01-02', true], ['2027-01-03', false]
  ]) {
    const cell = app.document.querySelector('[data-day="' + date + '"]');
    assert.equal(cell.querySelectorAll('.cal-chip').length, expected ? 1 : 0, date);
    assert.equal(!!cell.querySelector('.cal-chip-title'), expected, date);
    assert.equal(!!cell.querySelector('.cal-chip-time'), date === '2026-12-31', date);
    cell.click();
    assert.equal(!!app.byId('cal-detail').querySelector(selector), expected, date);
  }
  app.document.querySelector('[data-day="2027-01-01"]').click();
  assert.match(app.byId('cal-detail').innerHTML, /2026年12月31日.*2027年1月2日/);
  assert.match(app.byId('cal-detail').innerHTML, /35,000/);
  app.byId('cal-detail').querySelector(selector).click();
  assert.equal(app.byId('p-date').value, '2026-12-31');
  assert.equal(app.byId('p-end-date').value, '2027-01-02');
  assert.equal(app.byId('p-budget').value, '35000');
});

test('前月から月末を越えて続く予定を一覧に1回だけ表示し、人物で絞り込む', async () => {
  const app = await startApp({ records: { plans: {
    long: { date: '2026-12-01', endDate: '2027-02-01', title: '帰省', who: 'yuna' },
    finished: { date: '2026-12-30', endDate: '2026-12-31', title: '帰省の準備', who: 'yuna' },
    later: { date: '2027-02-01', title: '映画', who: 'yuna' }
  } } });
  app.tab('plans');
  assert.ok(app.byId('plan-list').querySelector('[data-plan="later"]')); // 今月の一覧は先々の予定も表示する
  app.byId('next-month').click();
  app.document.querySelector('[data-filter="yuna"]').click();
  const list = app.byId('plan-list');
  assert.deepEqual(list.querySelectorAll('[data-plan]').map(row => row.getAttribute('data-plan')), ['long']);
  app.document.querySelector('[data-view="calendar"]').click();
  app.document.querySelector('[data-day="2027-01-15"]').click();
  assert.ok(app.byId('cal-detail').querySelector('[data-plan="long"]'));
  app.document.querySelector('[data-filter="wataru"]').click();
  assert.equal(list.querySelector('[data-plan]'), null);
  assert.equal(app.byId('cal-detail').querySelector('[data-plan]'), null);
  assert.equal(app.document.querySelector('[data-day="2027-01-15"]').querySelector('.cal-chip'), null);
});

test('従来の単日予定を期間付きに変更し、0円と未入力を区別して再編集できる', async () => {
  const app = await startApp({ records: { plans: {
    old: { date: '2026-12-15', title: '公園', who: 'both', memo: '持ち物', time: '10:00' }
  } } });
  app.tab('plans');
  const row = () => app.byId('plan-list').querySelector('[data-plan="old"]');
  const nextDay = () => app.document.querySelector('[data-day="2026-12-16"]').querySelector('.cal-chip');
  assert.equal(nextDay(), null);
  row().click();
  assert.equal(app.byId('p-budget').value, '');
  app.input('p-end-date', '2026-12-17');
  app.input('p-budget', '0');
  app.byId('p-save').click();
  await app.settle();
  assert.ok(nextDay());
  const plan = app.control.records.plans.get('old');
  assert.equal(plan.plannedBudget, 0);
  assert.equal(plan.memo, '持ち物');
  assert.equal(plan.time, '10:00');
  assert.match(app.byId('plan-list').innerHTML, /仮予算 ¥0/);

  row().click();
  assert.equal(app.byId('p-budget').value, '0');
  app.input('p-budget', '');
  app.input('p-end-date', '');
  app.byId('p-save').click();
  await app.settle();
  assert.equal(app.control.records.plans.get('old').plannedBudget, null);
  assert.equal(nextDay(), null);
  assert.doesNotMatch(app.byId('plan-list').innerHTML, /仮予算/);
  row().click();
  assert.equal(app.byId('p-date').value, '2026-12-15');
  assert.equal(app.byId('p-budget').value, '');
});

test('終了日が開始日前の場合と不正な仮予算は下書きを残し、修正後に保存できる', async () => {
  const app = await startApp();
  app.tab('plans');
  app.byId('fab').click();
  app.input('p-title', '旅行');
  app.input('p-date', '2026-12-05');
  app.input('p-end-date', '2026-12-04');
  app.byId('p-save').click();
  assert.match(app.byId('p-error').textContent, /日/);

  app.input('p-end-date', '2026-12-05');
  for (const value of ['-1', '1.5', '1e3', '9007199254740992']) {
    app.input('p-budget', value);
    app.byId('p-save').click();
    assert.match(app.byId('p-error').textContent, /予算/);
    assert.equal(app.byId('p-title').value, '旅行');
    assert.equal(app.control.writes.length, 0);
  }
  app.input('p-budget', '8000');
  app.byId('p-save').click();
  await app.settle();
  assert.equal(app.control.records.plans.size, 1);
  assert.equal(app.visible('backdrop'), false);
});
