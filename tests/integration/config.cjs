'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const projectId = 'demo-futari-expense';
const host = '127.0.0.1';
const ports = Object.freeze({ auth: 9099, firestore: 8080, hub: 4400, logging: 4500, websocket: 9150, app: 4173 });
const baseURL = `http://${host}:${ports.app}`;
const authURL = `http://${host}:${ports.auth}`;
const firestoreURL = `http://${host}:${ports.firestore}`;
const apiKey = 'fake-emulator-api-key';
const sdkVersion = '10.12.2';
const accounts = Object.freeze(Object.fromEntries(['alpha', 'beta', 'outsider'].map(name => [name, Object.freeze({
  email: `${name}@example.test`, password: 'Emulator-only-fake-password-42!'
})])));

// Fail closed: no CLI/project/host overrides, production credentials or implicit defaults.
function assertSafeEnvironment({ running = false } = {}) {
  assert.ok(projectId.startsWith('demo-'));
  const expected = {
    GCLOUD_PROJECT: projectId,
    GOOGLE_CLOUD_PROJECT: projectId,
    FIREBASE_PROJECT: projectId,
    FIREBASE_AUTH_EMULATOR_HOST: `${host}:${ports.auth}`,
    FIRESTORE_EMULATOR_HOST: `${host}:${ports.firestore}`,
    FIREBASE_EMULATOR_HUB: `${host}:${ports.hub}`
  };
  for (const [key, value] of Object.entries(expected)) {
    if (process.env[key]) assert.equal(process.env[key], value, `${key} must be ${value}`);
  }
  if (process.env.FIREBASE_CONFIG) {
    const config = JSON.parse(process.env.FIREBASE_CONFIG);
    assert.equal(config.projectId, projectId, 'FIREBASE_CONFIG must use the demo project');
  }
  for (const key of ['GOOGLE_APPLICATION_CREDENTIALS', 'FIREBASE_TOKEN']) {
    assert.ok(!process.env[key], `Unset ${key}; these tests do not use production credentials`);
  }
  if (running) {
    assert.equal(process.env.FUTARI_EMULATOR_TEST, projectId, 'Run npm run test:integration');
    assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, expected.FIREBASE_AUTH_EMULATOR_HOST);
    assert.equal(process.env.FIRESTORE_EMULATOR_HOST, expected.FIRESTORE_EMULATOR_HOST);
  }
  const config = JSON.parse(fs.readFileSync(path.join(root, 'firebase.emulators.json'), 'utf8'));
  assert.deepEqual(Object.keys(config).sort(), ['emulators', 'firestore']);
  assert.deepEqual(config.firestore, { rules: 'tests/integration/firestore.rules' });
  assert.deepEqual(Object.keys(config.emulators).sort(), ['auth', 'firestore', 'hub', 'logging', 'singleProjectMode', 'ui']);
  for (const name of ['auth', 'firestore', 'hub', 'logging']) {
    const expectedConfig = { host, port: ports[name] };
    if (name === 'firestore') expectedConfig.websocketPort = ports.websocket;
    assert.deepEqual(config.emulators[name], expectedConfig);
  }
  assert.equal(config.emulators.ui.enabled, false);
  assert.equal(config.emulators.singleProjectMode, true);
}

async function localFetch(url, options = {}) {
  const target = new URL(url);
  assert.ok([authURL, firestoreURL, `http://${host}:${ports.hub}`, baseURL].includes(target.origin),
    `Refusing non-test endpoint: ${target.origin}`);
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`${options.method || 'GET'} ${target.pathname}: ${response.status} ${await response.text()}`);
  return response;
}

module.exports = { root, projectId, host, ports, baseURL, authURL, firestoreURL, apiKey, sdkVersion,
  accounts, assertSafeEnvironment, localFetch };
