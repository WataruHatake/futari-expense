const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, makeStorage } = require('./helpers/app.cjs');

function theme(app) {
  return app.document.documentElement.getAttribute('data-color-scheme');
}

function palette(app) {
  return app.document.documentElement.getAttribute('data-palette');
}

function choosePalette(app, id) {
  const radio = app.byId('palette-' + id);
  // The DOM double does not implement native radio-group selection.
  for (const option of app.document.querySelectorAll('[name="' + radio.getAttribute('name') + '"]')) {
    option.checked = option === radio;
  }
  radio.dispatchEvent({ type: 'change' });
}

test('all palette choices apply immediately and survive changes to the display mode', async () => {
  const app = await startApp();
  app.tab('settings');
  assert.equal(palette(app), 'original');
  for (const id of [
    'monochrome', 'cocoa-dusk', 'blue-horizon', 'blush-harmony', 'violet-dream',
    'cotton-bloom', 'earthy-moss', 'crystal-mist', 'candy-pop', 'midnight-linen',
    'rosy-overcast', 'original'
  ]) {
    choosePalette(app, id);
    assert.equal(palette(app), id);
  }
  choosePalette(app, 'blue-horizon');
  app.control.setDarkMode(true);
  assert.equal(theme(app), 'dark');
  assert.equal(palette(app), 'blue-horizon');
  app.input('pref-theme', 'light', 'change');
  assert.equal(palette(app), 'blue-horizon');
  assert.equal(app.control.writes.length, 0);
});

test('missing and unknown palettes preserve previous display preferences', async () => {
  for (const oldPalette of [undefined, 'unrecognized']) {
    const storage = makeStorage();
    storage.setItem('futari-expense.display.v1.alpha', JSON.stringify({
      theme: 'dark', startTab: 'plans', palette: oldPalette
    }));
    const app = await startApp({ storage });
    assert.equal(theme(app), 'dark');
    assert.ok(app.visible('panel-plans'));
    assert.equal(palette(app), 'original');
    assert.equal(app.byId('palette-original').checked, true);
  }
});

test('palette choices are restored per account on the same device', async () => {
  const storage = makeStorage();
  const app = await startApp({ storage });
  app.tab('settings');
  choosePalette(app, 'cotton-bloom');
  app.control.switchUser({ uid: 'beta' });
  await app.settle();
  assert.equal(palette(app), 'original');
  app.tab('settings');
  choosePalette(app, 'midnight-linen');
  app.control.switchUser({ uid: 'alpha' });
  await app.settle();
  assert.equal(palette(app), 'cotton-bloom');
  assert.equal(app.byId('palette-cotton-bloom').checked, true);
  const reopened = await startApp({ storage, user: { uid: 'beta' } });
  assert.equal(palette(reopened), 'midnight-linen');
  assert.equal(reopened.byId('palette-midnight-linen').checked, true);
});

test('theme applies immediately, start tab applies at next login, and settings stay on this device', async () => {
  const storage = makeStorage();
  const app = await startApp({ storage, darkMode: true });
  assert.equal(theme(app), 'dark');
  app.tab('settings');
  app.input('pref-theme', 'light', 'change');
  app.input('pref-start-tab', 'plans', 'change');
  assert.equal(theme(app), 'light');
  assert.ok(app.visible('panel-settings'));
  assert.equal(app.control.writes.length, 0);

  const reopened = await startApp({ storage, darkMode: true });
  assert.equal(theme(reopened), 'light');
  assert.ok(reopened.visible('panel-plans'));
  reopened.tab('analysis');
  reopened.control.notify('expenses');
  assert.ok(reopened.visible('panel-analysis'));

  const otherDevice = await startApp({ darkMode: true });
  assert.equal(theme(otherDevice), 'dark');
  assert.ok(otherDevice.visible('panel-expenses'));
});

test('switching accounts on a shared device restores each person’s theme and startup tab', async () => {
  const app = await startApp();
  app.tab('settings');
  app.input('pref-theme', 'dark', 'change');
  app.input('pref-start-tab', 'analysis', 'change');

  app.control.switchUser({ uid: 'beta' });
  await app.settle();
  assert.equal(theme(app), 'light');
  assert.ok(app.visible('panel-expenses'));
  app.tab('settings');
  app.input('pref-start-tab', 'settings', 'change');

  app.control.switchUser({ uid: 'alpha' });
  await app.settle();
  assert.equal(theme(app), 'dark');
  assert.ok(app.visible('panel-analysis'));
  app.control.switchUser({ uid: 'beta' });
  await app.settle();
  assert.ok(app.visible('panel-settings'));
});

test('automatic theme follows system changes while an explicit choice stays fixed', async () => {
  const app = await startApp();
  app.control.setDarkMode(true);
  assert.equal(theme(app), 'dark');
  app.input('pref-theme', 'light', 'change');
  app.control.setDarkMode(false);
  app.control.setDarkMode(true);
  assert.equal(theme(app), 'light');
  app.input('pref-theme', 'auto', 'change');
  assert.equal(theme(app), 'dark');
});

test('invalid or unavailable storage leaves the app usable', async () => {
  const storage = makeStorage();
  storage.setItem('futari-expense.display.v1.alpha', '{bad json');
  const malformed = await startApp({ storage });
  assert.ok(malformed.visible('panel-expenses'));
  assert.equal(malformed.byId('pref-theme').value, 'auto');
  storage.setItem('futari-expense.display.v1.alpha', '{"theme":"broken","startTab":"absent"}');
  assert.ok((await startApp({ storage })).visible('panel-expenses'));

  const unavailable = () => { throw new Error('storage unavailable'); };
  const app = await startApp({ storage: { getItem: unavailable, setItem: unavailable } });
  app.tab('settings');
  app.input('pref-theme', 'dark', 'change');
  assert.equal(theme(app), 'dark');
  assert.match(app.byId('pref-status').textContent, /保存できません/);
});

test('the demo changes only the current session', async () => {
  const storage = makeStorage();
  const app = await startApp({ user: null, storage });
  app.byId('btn-demo-login').click();
  app.tab('settings');
  app.input('pref-theme', 'dark', 'change');
  app.input('pref-start-tab', 'plans', 'change');
  choosePalette(app, 'candy-pop');
  assert.equal(theme(app), 'dark');
  assert.equal(palette(app), 'candy-pop');
  app.byId('btn-exit-demo').click();
  app.byId('btn-demo-login').click();
  assert.equal(theme(app), 'light');
  assert.equal(palette(app), 'original');
  assert.ok(app.visible('panel-expenses'));
});

test('reload runs immediately for a signed-in account with no pending changes', async t => {
  const replace = t.mock.fn();
  const confirm = t.mock.fn();
  const href = 'https://example.test/futari-expense/?filter=food&_reload=old#settings';
  const app = await startApp({ replace, confirm, href });
  app.tab('settings');
  assert.ok(app.visible('btn-reload-page'));
  app.byId('btn-reload-page').click();
  assert.equal(confirm.mock.callCount(), 0);
  assert.equal(replace.mock.callCount(), 1);
  const next = new URL(replace.mock.calls[0].arguments[0]);
  assert.equal(next.origin + next.pathname, 'https://example.test/futari-expense/');
  assert.equal(next.searchParams.get('filter'), 'food');
  assert.equal(next.hash, '#settings');
  assert.equal(next.searchParams.getAll('_reload').length, 1);
  assert.match(next.searchParams.get('_reload'), /^\d+$/);
});

test('reload lets the user keep or discard an unsaved budget', async t => {
  const replace = t.mock.fn();
  const confirm = t.mock.fn(() => false);
  const app = await startApp({ replace, confirm });
  app.tab('settings');
  app.input('set-budget', '24000');
  app.byId('btn-reload-page').click();
  assert.equal(confirm.mock.callCount(), 1);
  assert.equal(replace.mock.callCount(), 0);
  assert.equal(app.byId('set-budget').value, '24000');
  confirm.mock.mockImplementation(() => true);
  app.byId('btn-reload-page').click();
  assert.equal(confirm.mock.callCount(), 2);
  assert.equal(replace.mock.callCount(), 1);
  assert.equal(app.control.writes.length, 0);
});

test('reload stays disabled until all pending writes settle, including rejected writes', async t => {
  const replace = t.mock.fn();
  const app = await startApp({ replace });
  app.tab('settings');
  app.input('set-budget', '24000');
  const budgetWrite = app.control.holdNextWrite();
  app.byId('btn-save-settings').click();
  const reloadButton = app.byId('btn-reload-page');
  assert.equal(reloadButton.disabled, true);

  app.tab('expenses');
  app.byId('fab').click();
  app.input('f-amount', '100');
  const expenseWrite = app.control.holdNextWrite();
  app.byId('f-save').click();
  budgetWrite.release();
  await app.settle();
  assert.equal(reloadButton.disabled, true);
  reloadButton.click();
  assert.equal(replace.mock.callCount(), 0);
  expenseWrite.reject();
  await app.settle();
  assert.equal(reloadButton.disabled, false);
  app.byId('f-cancel').click();
  app.tab('settings');
  reloadButton.click();
  assert.equal(replace.mock.callCount(), 1);
});

test('demo reload asks before resetting the session, even without a budget draft', async t => {
  const replace = t.mock.fn();
  const confirm = t.mock.fn(() => false);
  const app = await startApp({ user: null, replace, confirm });
  app.byId('btn-demo-login').click();
  app.tab('settings');
  app.byId('btn-reload-page').click();
  assert.equal(confirm.mock.callCount(), 1);
  assert.equal(replace.mock.callCount(), 0);
  confirm.mock.mockImplementation(() => true);
  app.byId('btn-reload-page').click();
  assert.equal(replace.mock.callCount(), 1);
});

test('adding a plan uses the visible month, selected calendar day and selected person', async () => {
  const app = await startApp();
  const addButton = app.byId('fab');
  app.tab('plans');
  app.byId('next-month').click();
  assert.equal(addButton.getAttribute('aria-label'), '予定を追加');
  addButton.click();
  assert.equal(app.byId('p-date').value, '2027-01-01');
  app.byId('p-cancel').click();
  app.document.querySelector('[data-view="calendar"]').click();
  app.document.querySelector('[data-filter="yuna"]').click();
  const day = app.document.querySelector('[data-day="2027-01-18"]');
  day.click();
  assert.equal(app.document.getElementById('cal-add'), null);
  assert.equal(addButton.getAttribute('aria-label'), day.getAttribute('aria-label') + 'に予定を追加');
  addButton.click();
  assert.equal(app.byId('p-date').value, '2027-01-18');
  app.input('p-title', '予定テスト');
  app.byId('p-save').click();
  await app.settle();
  const plan = [...app.control.records.plans.values()][0];
  assert.equal(plan.who, 'yuna');
  assert.equal(plan.date, '2027-01-18');
});

test('カレンダー直下の矢印で前月・次月に移動し、年月表示と選択日がそろう', async () => {
  const app = await startApp();
  const scrolls = [];
  app.byId('cal-monthbar').scrollIntoView = options => scrolls.push(options.block);
  app.tab('plans');
  assert.equal(app.visible('cal-monthbar'), false);
  app.document.querySelector('[data-view="calendar"]').click();
  assert.equal(app.visible('cal-monthbar'), true);

  function assertMonth(label, date) {
    assert.equal(app.byId('month-label').textContent, label);
    assert.equal(app.byId('cal-month-label').textContent, label);
    assert.equal(app.byId('cal-grid').querySelector('.sel').getAttribute('data-day'), date);
  }

  assertMonth('2026年12月', '2026-12-06');
  app.byId('cal-next-month').click();
  assertMonth('2027年1月', '2027-01-01');
  app.byId('cal-prev-month').click();
  assertMonth('2026年12月', '2026-12-06');
  app.byId('cal-prev-month').click();
  assertMonth('2026年11月', '2026-11-01');
  app.byId('next-month').click();
  assertMonth('2026年12月', '2026-12-06');
  assert.deepEqual(scrolls, ['nearest', 'nearest', 'nearest']);
});
