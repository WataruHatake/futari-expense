const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers/app.cjs');

test('月表示の祝日は翌月の枠にも表示され、予定の絞り込みと件数に影響しない', async () => {
  const date = '2027-01-01';
  const plans = Object.fromEntries(Array.from({ length: 4 }, (_, i) => [
    'plan-' + i, { date, title: '予定 ' + (i + 1), who: 'wataru' }
  ]));
  const app = await startApp({ records: { plans } });
  const day = () => app.byId('cal-grid').querySelector('[data-day="' + date + '"]');
  app.tab('plans');
  app.document.querySelector('[data-view="calendar"]').click();

  assert.ok(day().classList.contains('out'));
  assert.equal(day().querySelector('.cal-holiday').getAttribute('title'), '元日');
  assert.match(day().getAttribute('aria-label'), /元日/);
  assert.equal(day().querySelectorAll('.cal-chip').length, 3);
  assert.ok(day().querySelector('.cal-more'));
  assert.equal(app.byId('cal-grid').querySelector('[data-day="2026-12-31"]').querySelector('.cal-holiday'), null);

  day().click();
  assert.ok(day().classList.contains('holiday'));
  assert.match(app.byId('cal-detail').innerHTML, /cal-day-holiday">元日/);
  assert.equal(app.byId('cal-detail').querySelectorAll('[data-plan]').length, 4);
  app.document.querySelector('[data-filter="yuna"]').click();
  assert.ok(day().querySelector('.cal-holiday'));
  assert.equal(day().querySelectorAll('.cal-chip').length, 0);
  assert.equal(app.control.writes.length, 0);
});

test('内閣府の祝日データは振替休日と祝日にはさまれた休日を含む', async () => {
  const app = await startApp();
  app.tab('plans');
  app.document.querySelector('[data-view="calendar"]').click();
  for (let i = 0; i < 3; i++) app.byId('prev-month').click();
  assert.equal(app.document.querySelector('[data-day="2026-09-22"]')
    .querySelector('.cal-holiday').getAttribute('title'), '休日');

  for (let i = 0; i < 6; i++) app.byId('next-month').click();
  assert.equal(app.document.querySelector('[data-day="2027-03-21"]')
    .querySelector('.cal-holiday').getAttribute('title'), '春分の日');
  assert.equal(app.document.querySelector('[data-day="2027-03-22"]')
    .querySelector('.cal-holiday').getAttribute('title'), '休日');
});
