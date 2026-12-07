'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { root, projectId, host, ports, authURL, firestoreURL, apiKey, sdkVersion, assertSafeEnvironment } = require('./config.cjs');

assertSafeEnvironment({ running: true });
assert.equal(require('firebase/package.json').version, sdkVersion);
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
function replaceOnce(pattern, replacement) {
  const matches = [...html.matchAll(new RegExp(pattern.source, 'g'))];
  assert.equal(matches.length, 1, `App initialization changed; review test adapter: ${pattern}`);
  html = html.replace(pattern, replacement);
}

// Only the in-memory HTTP response changes. Production index.html stays byte-for-byte intact.
replaceOnce(/var FIREBASE_CONFIG = \{[\s\S]*?\n      \};/, `var FIREBASE_CONFIG = ${JSON.stringify({
  apiKey, projectId, authDomain: `${host}:${ports.auth}`, appId: 'fake-emulator-app-id'
})};`);
const sdkFiles = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'];
for (const filename of sdkFiles) {
  const cdn = `https://www.gstatic.com/firebasejs/${sdkVersion}/${filename}`;
  assert.equal(html.split(cdn).length, 2, `Expected exactly one ${cdn} script`);
  html = html.replace(cdn, `/__sdk/${filename}`);
}
replaceOnce(/fb\.auth = firebase\.auth\(\);/,
  `fb.auth = firebase.auth();\n          fb.auth.useEmulator('${authURL}', { disableWarnings: true });`);
replaceOnce(/fb\.db = firebase\.firestore\(\);/,
  `fb.db = firebase.firestore();\n          fb.db.useEmulator('${host}', ${ports.firestore});`);
html = html.replace(/<link\b[^>]*https:\/\/fonts\.(?:googleapis|gstatic)\.com[^>]*>\s*/g, '');
assert.ok(!html.includes("projectId: 'futari-expense'"));

const files = new Map(sdkFiles.map(name => [`/__sdk/${name}`, {
  type: 'text/javascript; charset=utf-8', body: fs.readFileSync(path.join(root, 'node_modules/firebase', name))
}]));
for (const name of ['icon-180.png', 'icon-512.png']) {
  files.set('/' + name, { type: 'image/png', body: fs.readFileSync(path.join(root, name)) });
}
files.set('/', { type: 'text/html; charset=utf-8', body: html });
files.set('/index.html', files.get('/'));
files.set('/__health', { type: 'application/json', body: JSON.stringify({ projectId, sdkVersion }) });

const csp = ["default-src 'none'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:", "font-src 'self'", `connect-src 'self' ${authURL} ${firestoreURL}`,
  `frame-src ${authURL}`, "base-uri 'none'", "form-action 'self'", "object-src 'none'"].join('; ');
const server = http.createServer((req, res) => {
  const entry = req.method === 'GET' && files.get(new URL(req.url, `http://${host}:${ports.app}`).pathname);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', csp);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!entry) { res.writeHead(404); res.end('Not found'); return; }
  res.setHeader('Content-Type', entry.type);
  res.end(entry.body);
});
server.listen(ports.app, host, () => console.log(`Test app: http://${host}:${ports.app} (${projectId})`));
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.close(() => process.exit(0)));
