'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { root, projectId, host, ports, assertSafeEnvironment } = require('../tests/integration/config.cjs');

async function main() {
  assertSafeEnvironment();
  const args = process.argv.slice(2);
  assert.ok(args.length <= 1 && (!args.length || ['--project=chromium', '--project=webkit'].includes(args[0])),
    'Supported options: --project=chromium or --project=webkit');
  const browserName = args[0] === '--project=chromium' ? 'chromium' : 'webkit';
  const executable = require('@playwright/test')[browserName].executablePath();
  assert.ok(fs.existsSync(executable), `Browser missing. Run: npx playwright install ${browserName}`);
  const java = spawnSync('java', ['-version'], { encoding: 'utf8' });
  const version = (java.stderr || java.stdout || '').match(/version "(\d+)/);
  assert.ok(java.status === 0 && version && Number(version[1]) >= 21, 'JDK 21 or later is required; see docs/firebase-integration.md');
  // Do not silently attach to an emulator or app already running on these ports.
  for (const port of Object.values(ports)) {
    await new Promise((resolve, reject) => {
      const probe = net.createServer();
      probe.once('error', () => reject(new Error(`Port ${port} is in use; stop the other process first`)));
      probe.listen(port, host, () => probe.close(resolve));
    });
  }
  const firebaseBin = path.join(root, 'node_modules/firebase-tools/lib/bin/firebase.js');
  const project = args[0] || '--project=webkit';
  const command = `node node_modules/@playwright/test/cli.js test --config=tests/integration/playwright.config.cjs ${project}`;
  // The CLI otherwise fetches firebase-public.firebaseio.com/cli.json at startup.
  // Its supported CI mode disables that check. A temporary config also prevents
  // reuse of a developer's saved Firebase login and analytics opt-in.
  const cliConfigDir = fs.mkdtempSync(path.join(os.tmpdir(), 'futari-emulator-config-'));
  fs.mkdirSync(path.join(cliConfigDir, 'configstore'));
  fs.writeFileSync(path.join(cliConfigDir, 'configstore/firebase-tools.json'), JSON.stringify({ usage: false }));
  const cleanup = () => fs.rmSync(cliConfigDir, { recursive: true, force: true });
  const child = spawn(process.execPath, [firebaseBin, 'emulators:exec', '--only', 'auth,firestore',
    '--project', projectId, '--config', 'firebase.emulators.json', '--non-interactive', command], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, FUTARI_EMULATOR_TEST: projectId,
      GCLOUD_PROJECT: projectId, GOOGLE_CLOUD_PROJECT: projectId,
      CI: '1', NO_UPDATE_NOTIFIER: '1', XDG_CONFIG_HOME: cliConfigDir,
      NO_PROXY: [process.env.NO_PROXY, '127.0.0.1', 'localhost', '::1'].filter(Boolean).join(',') }
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal));
  child.once('error', error => { cleanup(); console.error(error.message); process.exitCode = 1; });
  child.once('exit', code => { cleanup(); process.exitCode = code ?? 1; });
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
