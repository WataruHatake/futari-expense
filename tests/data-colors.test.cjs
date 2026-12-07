const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers/app.cjs');

function background(element) {
  return element.getAttribute('style').match(/(?:^|;)\s*background(?:-color)?:\s*([^;]+)/)?.[1].trim();
}

test('expense rows, category picker, donut segments and legend share each category color', async () => {
  const categories = ['food', 'cafe', 'transport', 'play', 'shopping', 'travel', 'gift', 'other'];
  const expenses = Object.fromEntries(categories.map((category, index) => [category, {
    category, date: '2026-12-06', payer: 'wataru', amount: 1000 - index
  }]));
  const app = await startApp({ records: { expenses } });
  app.byId('fab').click();
  for (const id of categories) {
    const color = 'var(--cat-' + id + ')';
    const row = app.byId('expense-list').querySelector('[data-expense="' + id + '"]');
    const pick = app.byId('f-cats').querySelector('[data-pick="' + id + '"]');
    assert.equal(background(row.querySelector('.cat-dot')), color);
    assert.equal(background(pick.querySelector('.dot')), color);
  }
  app.byId('f-cancel').click();
  app.tab('analysis');
  const donut = app.byId('donut-area');
  const colors = categories.map(id => 'var(--cat-' + id + ')');
  const segments = donut.querySelectorAll('[stroke-dasharray]');
  assert.deepEqual(segments.map(segment => segment.getAttribute('stroke')), colors);
  assert.deepEqual(donut.querySelectorAll('.cat-dot').map(background), colors);
  const bars = app.byId('burden-area').querySelectorAll('.bar-fill');
  assert.deepEqual(bars.map(background), ['var(--person-wataru)', 'var(--person-yuna)']);
});

test('plan filters, form, list and calendar share each participant color', async () => {
  const people = ['both', 'wataru', 'yuna'];
  const plans = Object.fromEntries(people.map((who, i) => [who, {
    who, date: '2026-12-' + (10 + i), title: who
  }]));
  const app = await startApp({ records: { plans } });
  app.tab('plans');
  app.byId('fab').click();
  for (const who of people) {
    const color = 'var(--person-' + who + ')';
    const filter = app.byId('plan-filters').querySelector('[data-filter="' + who + '"]');
    const pick = app.byId('p-who').querySelector('[data-pick="' + who + '"]');
    const row = app.byId('plan-list').querySelector('[data-plan="' + who + '"]');
    assert.equal(background(filter.querySelector('.dot')), color);
    assert.equal(background(pick.querySelector('.dot')), color);
    assert.equal(background(row.querySelector('.dot')), color);
  }
  app.byId('p-cancel').click();
  app.document.querySelector('[data-view="calendar"]').click();
  for (const [who, { date }] of Object.entries(plans)) {
    const cell = app.byId('cal-grid').querySelector('[data-day="' + date + '"]');
    assert.equal(background(cell.querySelector('.cal-chip')), 'var(--person-' + who + ')');
  }
});
