// Run with npm run test:privacy. Only a disposable, loopback-only Firestore emulator is used.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import {
  collection, connectFirestoreEmulator, deleteDoc, doc, getDocFromServer, getDocsFromServer,
  getFirestore, setDoc, setLogLevel, updateDoc,
} from 'firebase/firestore'
import { createPersonalBackend, PRIVATE_UNAVAILABLE } from '../src/lib/personal-backend'

const projectId = 'demo-futari-privacy'
const host = '127.0.0.1'
const temp = createServer().listen(0, host)
await once(temp, 'listening')
const address = temp.address()
assert.ok(address && typeof address !== 'string')
const port = address.port
await new Promise<void>(resolve => temp.close(() => resolve()))
const directory = join(homedir(), '.cache/firebase/emulators')
const jar = process.env.FIRESTORE_EMULATOR_JAR ?? join(directory,
  readdirSync(directory).filter(name => /^cloud-firestore-emulator-v[\d.]+\.jar$/.test(name)).sort().at(-1) ?? 'missing')
const server = spawn('java', ['-jar', jar, '--host', host, '--port', String(port), '--project_id', projectId], { stdio: 'ignore' })
const apps: FirebaseApp[] = []
setLogLevel('silent')
const endpoint = 'http://' + host + ':' + port + '/emulator/v1/projects/' + projectId + ':securityRules'

async function loadRules(content: string) {
  for (let attempt = 0; attempt < 80 && server.exitCode === null; attempt++) {
    const result = await fetch(endpoint, {
      method: 'PUT', body: JSON.stringify({ rules: { files: [{ content }] } }),
    }).catch(() => null)
    if (!result) { await delay(125); continue }
    assert.ok(result.ok, await result.text())
    return
  }
  throw new Error('Check Java 21 and FIRESTORE_EMULATOR_JAR.')
}

function session(uid?: string, verified = true) {
  const app = initializeApp({ projectId }, 'user-' + apps.length)
  apps.push(app)
  const db = getFirestore(app)
  connectFirestoreEmulator(db, host, port, uid ? {
    mockUserToken: { sub: uid, email: uid + '@example.test', email_verified: verified },
  } : {})
  return db
}

const denied = (operation: Promise<unknown>) => assert.rejects(operation, { code: 'permission-denied' })
const timeout = setTimeout(() => { server.kill(); throw Error('Privacy test timed out') }, 45000)
try {
  const template = readFileSync('firestore.rules', 'utf8')
  await loadRules(template.replace('__MEMBER_1__', 'alpha@example.test').replace('__MEMBER_2__', 'beta@example.test'))
  const a = session('alpha'), b = session('beta'), stranger = session('third'), anon = session()
  const entry = 'personalLedgers/alpha/entries/test'
  const profile = 'personalLedgers/alpha/settings/main'
  for (const path of ['expenses/a', 'plans/b', 'settings/main']) {
    await setDoc(doc(a, path), { test: 1 })
    assert.equal((await getDocFromServer(doc(b, path))).data()?.test, 1)
    await updateDoc(doc(b, path), { test: 2 })
    await denied(getDocFromServer(doc(stranger, path)))
    await denied(setDoc(doc(anon, path), { test: 3 }))
  }
  console.log('PASS Shared expenses, plans, settings accessible by both members only')
  for (const path of [entry, profile]) {
    await setDoc(doc(a, path), { test: 1 })
    await updateDoc(doc(a, path), { test: 2 })
    assert.equal((await getDocFromServer(doc(a, path))).data()?.test, 2)
    for (const other of [b, stranger, anon, session('alpha', false)]) {
      await denied(getDocFromServer(doc(other, path)))
      await denied(setDoc(doc(other, path), { test: 3 }))
      await denied(updateDoc(doc(other, path), { test: 4 }))
      await denied(deleteDoc(doc(other, path)))
    }
    await deleteDoc(doc(a, path))
  }
  await denied(getDocsFromServer(collection(b, 'personalLedgers/alpha/entries')))
  await denied(getDocsFromServer(collection(a, 'personalLedgers/beta/entries')))
  await denied(setDoc(doc(stranger, 'personalLedgers/third/entries/test'), { test: 5 }))
  await denied(setDoc(doc(b, entry), { test: 5 }))
  await denied(getDocFromServer(doc(a, 'expenses/a/private/x')))
  console.log('PASS Owner-only entries, profile, categories, list/read/create/update/delete restrictions')

  let user = 'alpha'
  const store = createPersonalBackend(a, 'alpha', () => user)
  const input = { kind: 'income' as const, date: '2026-12-01', amount: 100, title: 'private', memo: '', category: 'salary' }
  await assert.rejects(store.addEntry(input))
  let stop: () => void = () => {}
  let ready!: () => void
  const initialized = new Promise<void>(resolve => { ready = resolve })
  const synced = new Promise<string>((resolve, reject) => {
    stop = store.start(data => {
      ready()
      if (data.profile.member === 'wataru' && data.entries[0]?.amount === 100) resolve(data.entries[0].id)
    }, reject)
  })
  await initialized
  await store.saveMember('wataru')
  await store.saveCategory('custom_test', { name: 'private', icon: 'game' })
  await store.addEntry(input)
  const id = await synced
  await store.updateEntry(id, { ...input, amount: 110 })
  assert.equal((await getDocFromServer(doc(a, 'personalLedgers/alpha/entries', id))).data()?.amount, 110)
  assert.equal((await getDocsFromServer(collection(b, 'personalLedgers/beta/entries'))).size, 0)
  user = 'beta'
  await assert.rejects(store.deleteEntry(id))
  user = 'alpha'
  await store.deleteEntry(id)
  stop()
  await assert.rejects(store.addEntry(input))
  console.log('PASS Live personal backend, account switch and closed session')
  await loadRules("rules_version = '2'; service cloud.firestore { match /databases/{db}/documents/{path=**} { allow read, write: if request.auth != null; } }")
  await assert.rejects(new Promise((resolve, reject) => { store.start(resolve, reject) }), { message: PRIVATE_UNAVAILABLE })
  await assert.rejects(store.addEntry(input))
  console.log('PASS Legacy blanket rule cannot activate personal mode')
} finally {
  clearTimeout(timeout)
  await Promise.all(apps.map(app => deleteApp(app)))
  server.kill()
}
