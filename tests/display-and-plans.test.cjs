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

test('adding a plan uses the visible month, selected calendar day and selected person', async () => {
  const app = await startApp();
  app.tab('plans');
  app.byId('next-month').click();
  app.byId('fab').click();
  assert.equal(app.byId('p-date').value, '2027-01-01');
  app.byId('p-cancel').click();
  app.document.querySelector('[data-view="calendar"]').click();
  app.document.querySelector('[data-filter="yuna"]').click();
  app.document.querySelector('[data-day="2027-01-18"]').click();
  app.byId('fab').click();
  assert.equal(app.byId('p-date').value, '2027-01-18');
  app.input('p-title', '予定テスト');
  app.byId('p-save').click();
  await app.settle();
  const plan = [...app.control.records.plans.values()][0];
  assert.equal(plan.who, 'yuna');
  assert.equal(plan.date, '2027-01-18');
});
