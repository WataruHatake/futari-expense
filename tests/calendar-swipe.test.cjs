const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers/app.cjs');

async function openCalendar() {
  const app = await startApp();
  app.evaluate('window').innerWidth = 402;
  app.tab('plans');
  app.document.querySelector('[data-view="calendar"]').click();
  const grid = app.byId('cal-grid');
  return {
    month: () => app.byId('cal-month-label').textContent,
    pointer(type, details = {}, onCalendar = true) {
      (onCalendar ? grid : app.document).dispatchEvent({
        type, pointerType: 'touch', pointerId: 1, isPrimary: true,
        clientX: 200, clientY: 200, timeStamp: 100, ...details
      });
    },
    clickIsSuppressed() {
      let suppressed = false;
      grid.dispatchEvent({
        type: 'click', detail: 1, stopPropagation() {},
        preventDefault() { suppressed = true; }
      });
      return suppressed;
    }
  };
}

test('カレンダーの横フリックで月を移動し、直後のクリックによる日付選択を防ぐ', async () => {
  const cal = await openCalendar();
  cal.pointer('pointerdown');
  cal.pointer('pointermove', { clientX: 145, clientY: 204, timeStamp: 170 });
  cal.pointer('pointerup', { clientX: 110, clientY: 209, timeStamp: 230 });
  assert.equal(cal.month(), '2027年1月');
  assert.equal(cal.clickIsSuppressed(), true);

  cal.pointer('pointerdown');
  cal.pointer('pointerup', { clientX: 202, timeStamp: 180 });
  assert.equal(cal.clickIsSuppressed(), false);

  cal.pointer('pointerdown');
  cal.pointer('pointerup', { clientX: 295, clientY: 196, timeStamp: 260 });
  assert.equal(cal.month(), '2026年12月');
});

test('短い動き、縦や斜めの動き、長押し、端のスワイプ、複数指では月を移動しない', async () => {
  const cal = await openCalendar();
  for (const [start, end] of [
    [{}, { clientX: 150, timeStamp: 240 }],
    [{}, { clientX: 110, clientY: 245, timeStamp: 240 }],
    [{}, { clientX: 110, timeStamp: 900 }],
    [{ clientX: 10 }, { clientX: 105, timeStamp: 240 }],
    [{ pointerType: 'mouse' }, { clientX: 110, timeStamp: 240 }]
  ]) {
    cal.pointer('pointerdown', start);
    cal.pointer('pointerup', end);
    assert.equal(cal.month(), '2026年12月');
  }

  cal.pointer('pointerdown');
  cal.pointer('pointermove', { clientX: 198, clientY: 225 });
  cal.pointer('pointerup', { clientX: 110, timeStamp: 240 });
  assert.equal(cal.month(), '2026年12月');

  cal.pointer('pointerdown');
  cal.pointer('pointerdown', { isPrimary: false, pointerId: 2 });
  cal.pointer('pointerup', { clientX: 110, timeStamp: 240 });
  assert.equal(cal.month(), '2026年12月');

  cal.pointer('pointerdown');
  cal.pointer('pointerdown', { isPrimary: false, pointerId: 2 }, false);
  cal.pointer('pointerup', { clientX: 110, timeStamp: 240 });
  assert.equal(cal.month(), '2026年12月');

  cal.pointer('pointerdown');
  cal.pointer('pointercancel');
  cal.pointer('pointerup', { clientX: 110, timeStamp: 240 });
  assert.equal(cal.month(), '2026年12月');
});
