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
import { createFirebaseBackend } from '../src/lib/backend'
import { recurringEntries, type RecurringRule } from '../src/lib/recurring'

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
  const rule: RecurringRule<typeof input> = { entry: input, frequency: 'monthly', endDate: null, revision: 1, ts: 1 }
  const start = { type: 'start' as const, id: 'private', rule }
  await store.changeRecurring(start)
  const snapshot = (await getDocFromServer(doc(a, profile))).data()!
  assert.equal(snapshot.member, 'wataru')
  assert.equal(snapshot.expenseCategories.custom_test.name, 'private')
  assert.deepEqual(snapshot.recurring.private.entry, input)
  await denied(getDocFromServer(doc(b, profile)))
  assert.equal((await getDocFromServer(doc(b, 'settings/main'))).data()?.recurring, undefined)
  const occurrences = recurringEntries(snapshot.recurring, '2027-02-01')
  assert.equal(occurrences.length, 3)
  const once = { type: 'once' as const, occurrence: occurrences[0].occurrence, entry: null }
  await store.changeRecurring(once)
  await assert.rejects(store.changeRecurring(once), /開き直し/)
  assert.equal(recurringEntries((await getDocFromServer(doc(a, profile))).data()?.recurring, '2027-02-01').length, 2)
  const backend = createFirebaseBackend(a, { requireServerRead: () => true, onServerReadConfirmed() {} }, 'alpha', () => user)
  const shared = { ...rule, entry: { ...input, title: 'shared', payer: 'split', splitMode: 'equal' as const,
    splitAmtWataru: null, splitAmtYuna: null, splitPctWataru: null } }
  await Promise.all([
    backend.changeRecurring({ type: 'start', id: 'one', rule: shared }),
    backend.changeRecurring({ type: 'start', id: 'two', rule: shared }),
    backend.saveSettings('2026-12', { budget: 2000, leftoverMode: 'save', ratio: { wataru: 1, yuna: 1 } }),
  ])
  const settings = (await getDocFromServer(doc(b, 'settings/main'))).data()!
  assert.deepEqual(Object.keys(settings.recurring).sort(), ['one', 'two'])
  assert.equal(settings.budgetHistory['2026-12'].budget, 2000)
  assert.equal(settings.recurring.one.entry.title, 'shared')
  await backend.changeRecurring({ type: 'future', id: 'one', revision: 1, through: '2026-11-30', replacement: null })
  const afterSchedules = (await getDocFromServer(doc(b, 'settings/main'))).data()!
  assert.deepEqual(Object.keys(afterSchedules.recurring), ['two'])
  console.log('PASS Private and shared schedules isolated, concurrent changes retained, stale exceptions rejected')

  const partner = createFirebaseBackend(b, { requireServerRead: () => true, onServerReadConfirmed() {} }, 'beta', () => 'beta')
  const config = { date: '2025-01-01', opening: 5000, goal: 100000 }
  const first = { date: '2025-01-02', kind: 'wataru' as const, amount: 3000, memo: '' }
  const second = { ...first, kind: 'yuna' as const, amount: 2000 }
  await backend.changeJointAccount({ type: 'config', previous: null, next: config })
  await Promise.all([
    backend.changeJointAccount({ type: 'entry', id: 'first', previous: null, next: first }),
    partner.changeJointAccount({ type: 'entry', id: 'second', previous: null, next: second }),
  ])
  const corrected = { ...first, amount: 3500 }
  await partner.changeJointAccount({ type: 'entry', id: 'first', previous: first, next: corrected })
  await assert.rejects(backend.changeJointAccount({ type: 'entry', id: 'first', previous: first, next: { ...first, amount: 4000 } }))
  await assert.rejects(backend.changeJointAccount({ type: 'entry', id: 'first', previous: first, next: null }))
  assert.deepEqual((await getDocFromServer(doc(a, 'settings/main'))).data(), {
    ...afterSchedules, jointAccount: { config, entries: { first: corrected, second } },
  })
  // The same delivery reference produces one entry ID on both devices.
  const sameNotice = { type: 'entry' as const, id: 'notice_sample', previous: null, next: first }
  const attempts = await Promise.allSettled([backend.changeJointAccount(sameNotice), partner.changeJointAccount(sameNotice)])
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1)
  assert.deepEqual((await getDocFromServer(doc(b, 'settings/main'))).data()!.jointAccount.entries,
    { first: corrected, second, notice_sample: first })
  // Each preview has different IDs. Concurrent imports must still commit only one complete batch.
  const batch = (prefix: string) => ({ type: 'deposits' as const, next: [
    { id: 'csv_' + prefix + '1', date: '2025-01-04', amount: 10000, kind: 'wataru' as const, matches: 0 },
    { id: 'csv_' + prefix + '2', date: '2025-01-04', amount: 7000, kind: 'yuna' as const, matches: 0 },
  ] })
  const imports = await Promise.allSettled([
    backend.changeJointAccount(batch('a')), partner.changeJointAccount(batch('b')),
  ])
  assert.equal(imports.filter(result => result.status === 'fulfilled').length, 1)
  const winner = imports[0].status === 'fulfilled' ? 'a' : 'b'
  assert.deepEqual((await getDocFromServer(doc(b, 'settings/main'))).data()!.jointAccount.entries, {
    first: corrected, second, notice_sample: first,
    ['csv_' + winner + '1']: { ...first, date: '2025-01-04', amount: 10000 },
    ['csv_' + winner + '2']: { ...second, date: '2025-01-04', amount: 7000 },
  })
  console.log('PASS Concurrent bank statement imports save one complete copy')
  console.log('PASS Joint account retains both deposits and other settings, stale edits and deletions rejected')

  await store.addEntry(input)
  const id = await synced
  await store.updateEntry(id, { ...input, amount: 110 })
  assert.equal((await getDocFromServer(doc(a, 'personalLedgers/alpha/entries', id))).data()?.amount, 110)
  assert.equal((await getDocsFromServer(collection(b, 'personalLedgers/beta/entries'))).size, 0)
  user = 'beta'
  await assert.rejects(backend.changeRecurring({ type: 'start', id: 'three', rule: shared }))
  await assert.rejects(backend.changeJointAccount({ type: 'entry', id: 'second', previous: second, next: null }))
  await assert.rejects(store.changeRecurring(start))
  await assert.rejects(store.deleteEntry(id))
  user = 'alpha'
  await store.deleteEntry(id)

  const privateEntries = collection(a, 'personalLedgers/alpha/entries')
  const expense = { ...shared.entry, kind: 'expense' as const, category: 'food', amount: 2200, excludeFromRatio: true }
  const original = { ...expense, ts: 123 }
  await setDoc(doc(a, 'expenses/move'), original)
  const move = { from: 'shared' as const, previous: { ...original, id: 'move' }, data: { ...expense, memo: 'owner only' } }
  user = 'beta'
  await assert.rejects(store.moveEntry(move))
  user = 'alpha'
  await updateDoc(doc(b, 'expenses/move'), { amount: 2300 })
  await assert.rejects(store.moveEntry(move))
  assert.equal((await getDocFromServer(doc(b, 'expenses/move'))).data()?.amount, 2300)
  assert.equal((await getDocsFromServer(privateEntries)).size, 0)

  const latest = { ...move, previous: { ...move.previous, amount: 2300 } }
  const moves = await Promise.allSettled([store.moveEntry(latest), store.moveEntry(latest)])
  assert.equal(moves.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal((await getDocFromServer(doc(b, 'expenses/move'))).exists(), false)
  const moved = await getDocsFromServer(privateEntries)
  assert.equal(moved.size, 1)
  const own = moved.docs[0]
  assert.notEqual(own.id, 'move')
  await denied(getDocFromServer(doc(b, own.ref.path)))
  const expected = { ts: original.ts, kind: expense.kind, category: expense.category, date: expense.date,
    title: expense.title, amount: expense.amount, memo: 'owner only' }
  assert.deepEqual(own.data(), expected)
  const publish = { from: 'personal' as const, previous: { ...expected, id: own.id, payer: 'wataru' },
    data: { ...expense, title: 'published', amount: 2400 } }
  await store.moveEntry(publish)
  await assert.rejects(store.moveEntry(publish))
  assert.equal((await getDocsFromServer(privateEntries)).size, 0)
  const publicDocs = (await getDocsFromServer(collection(b, 'expenses'))).docs.filter(d => d.id !== 'a')
  assert.equal(publicDocs.length, 1)
  const published = publicDocs[0]
  assert.notEqual(published.id, own.id)
  assert.deepEqual(published.data(), { ...publish.data, ts: original.ts })
  console.log('PASS Atomic moves in both directions, private fields isolated, stale and duplicate moves rejected')

  // Move one occurrence, then move only the future of the same rule. Keep January shared.
  const [december] = recurringEntries({ two: shared }, '2026-12-01')
  const oneMove = { from: 'shared' as const, previous: december, data: { ...shared.entry, title: 'owner only' } }
  await store.moveEntry(oneMove)
  await assert.rejects(store.moveEntry(oneMove))
  const singles = await getDocsFromServer(privateEntries)
  assert.equal(singles.size, 1)
  assert.equal(singles.docs[0].data().title, 'owner only')
  const future = { through: '2027-01-01', revision: 2, schedule: { frequency: 'monthly' as const, endDate: null },
    newRuleId: 'moved' }
  const next = { ...shared.entry, date: '2027-02-01' }
  const futureMove = { from: 'shared' as const, previous: { ...next, id: 'two' },
    data: { ...next, title: 'private schedule' }, future }
  // A conflicting destination must not end the source series.
  await assert.rejects(store.moveEntry({ ...futureMove, future: { ...future, newRuleId: 'private' } }))
  await store.moveEntry(futureMove)
  const remaining = (await getDocFromServer(doc(b, 'settings/main'))).data()!
  assert.deepEqual(recurringEntries(remaining.recurring, '2027-03-01').map(e => e.date), ['2027-01-01'])
  assert.equal(remaining.recurring.two.entry.title, 'shared')
  const ownRules = (await getDocFromServer(doc(a, profile))).data()!.recurring
  assert.deepEqual(ownRules.moved.entry, { ...input, date: next.date, title: 'private schedule' })
  assert.deepEqual(ownRules.private.entry, input)
  console.log('PASS Single occurrence and future moves preserve history and unrelated rules')

  stop()
  await assert.rejects(store.moveEntry({ ...move, previous: { ...publish.data, id: published.id, ts: original.ts } }))
  assert.ok((await getDocFromServer(published.ref)).exists())
  await assert.rejects(store.changeRecurring(start))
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
