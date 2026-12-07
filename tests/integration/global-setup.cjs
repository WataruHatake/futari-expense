'use strict';

const assert = require('node:assert/strict');
const { projectId, host, ports, authURL, apiKey, accounts, localFetch, assertSafeEnvironment } = require('./config.cjs');

module.exports = async function globalSetup() {
  assertSafeEnvironment({ running: true });
  const hub = await (await localFetch(`http://${host}:${ports.hub}/emulators`)).json();
  for (const name of ['auth', 'firestore']) {
    assert.equal(hub[name]?.host, host, `Unexpected ${name} emulator host`);
    assert.equal(hub[name]?.port, ports[name], `Unexpected ${name} emulator port`);
  }
  // Only this fixed demo namespace is cleared; do not use Firebase Admin credentials.
  await localFetch(`${authURL}/emulator/v1/projects/${projectId}/accounts`, { method: 'DELETE' });
  for (const account of Object.values(accounts)) {
    await localFetch(`${authURL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...account, returnSecureToken: true })
    });
  }
};
