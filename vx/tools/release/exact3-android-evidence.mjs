import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { crmInputs, pilots, selected } from '../native-kit/cohort.mjs'
import { kitRevision } from '../native-kit/exact3-kit.mjs'
import { releaseApps as apps, hash } from '../native-kit/exact3-payload.mjs'
import { offlineDigest } from './exact3-android-offline.mjs'
import { runInfo, serializeReport } from './exact3-evidence.mjs'

const hex = /^[a-f0-9]{64}$/
const project = 'vezham-labs/vx-fe-exact'

const slots = ['first', 'second']
// vx-bot/NOTE: The public rehearsal never accepts a live tenant, signing input or secret.
export const androidRehearsal = Object.freeze({
  issuer: 'https://login.example.invalid',
  origin: 'https://api.example.invalid',
  client: 'todos-android'
})

// vx-bot/NOTE: Exact c4ad1946, Android core, present enter(workspace: string). Recheck when the module contract changes.
export const androidAccountSchema =
  '248bb84b06233665b2f43977dc54229ec49203cc0747f2e088b9542b679344ba'
const required = [
  'AndroidManifest.xml',
  'resources.arsc',
  'assets/ExactModules.json',
  'assets/app.ibc',
  'assets/app.plan',
  'classes.dex',
  'lib/arm64-v8a/libexact_android.so',
  'lib/arm64-v8a/libsqliteJni.so'
]

const checkFiles = (files, expected, apk) => {
  assert(Array.isArray(files) && files.length >= expected.length)
  const names = new Set()
  for (const row of files) {
    const { file, size, mode, sha256 } = row
    assert.match(file, /^[a-zA-Z0-9_./-]+$/)
    assert(!file.split('/').some(s => ['', '.', '..'].includes(s)))
    assert(!names.has(file), 'Duplicate member ' + file)
    names.add(file)
    assert(
      Number.isSafeInteger(size) && size > 0 && size <= 128 * 1024 * 1024,
      file
    )
    assert(Number.isInteger(mode) && mode >= 0 && mode <= 0o777, file)
    assert.match(sha256, hex)
    if (apk) {
      assert([0, 8].includes(row.method))
      if (file.startsWith('lib/')) {
        assert.match(file, /^lib\/arm64-v8a\/[^/]+\.so$/)
        assert.equal(row.method, 0)
      }
      assert(
        !file.startsWith('META-INF/') && file !== 'assets/exact-origin.txt',
        file
      )
    }
  }
  for (const name of expected) assert(names.has(name), 'Missing ' + name)
}

// vx-bot/NOTE: Keep every file and its order, mode and compression method.
// Disposable signatures, ZIP timestamps and alignment padding belong to the container.
const checkEntries = (entries, product) => {
  if (product === 'crm') {
    const base = required.filter(
      name =>
        !name.endsWith('/libsqliteJni.so') &&
        name !== 'assets/ExactModules.json'
    )
    checkFiles(entries, base, true)
    assert(!entries.some(row => row.file.endsWith('/libsqliteJni.so')))
  } else checkFiles(entries, required, true)
}

export const androidEntries = (file, product) => {
  const rows = JSON.parse(
    execFileSync(
      'python3',
      ['-I', join(import.meta.dirname, 'exact3-android-entries.py'), file],
      { encoding: 'utf8' }
    )
  )
  checkEntries(rows, product)
  return rows
}
export const androidDigest = value => hash(JSON.stringify(value))

const checkBuild = (report, product, commit, slot, savedLab) => {
  const { run, build, apk, runner, buildId, digest } = report
  assert.equal(report.commit, commit)
  assert.equal(report.product, product)
  assert.equal(run.repository, project)
  assert.equal(run.slot, slot)
  for (const k of ['id', 'attempt']) assert.match(run[k], /^[1-9]\d*$/)
  assert.match(
    buildId,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  )
  for (const value of [runner, apk, digest]) assert.match(value, hex)
  assert.equal(build.bundle, apps[product].id)
  assert.equal(build.profile, 'release')
  assert.equal(build.cleartext, false)
  assert.equal(build.abi, 'arm64-v8a')
  assert.equal(build.tools.exact, kitRevision)
  assert.equal(build.tools.ndk, '27.1.12297006')
  assert.equal(build.tools.platform, 'android-37.2')
  assert.equal(build.tools.buildTools, '37.0.0')
  assert.match(build.tools.rust, /^rustc 1\.100\.1 /)
  assert.equal(build.tools.bun, '1.4.5')
  assert.match(build.tools.node, /^v24\./)
  assert.match(build.tools.java, /^javac 21\./)
  for (const name of [
    'cargoLock',
    'standardLock',
    'bunLock',
    'libraries',
    'esbuild',
    'tsc',
    'androidJar',
    'd8',
    'clang',
    'androidTool'
  ])
    assert.match(build.tools[name], hex)
  const provider = product === 'todos' ? 'todo-store' : 'notebook'
  const dir = 'modules/' + provider + '/'
  const sources =
    product === 'todos'
      ? ['connected.ts', 'workspace.ts']
      : ['notes.ts', 'preview.contract']
  const account = product === 'todos' && !savedLab
  if (account) {
    assert(build.account, 'Missing standalone Android sign-in evidence')
    assert.match(build.account.implementation, hex)
    assert.deepEqual(build.account, {
      settings: androidRehearsal,
      enter: androidAccountSchema,
      implementation: build.account.implementation
    })
  } else assert(!Object.hasOwn(build, 'account'))
  if (product === 'crm') assert.equal(build.offlinePackager, offlineDigest)
  else assert(!Object.hasOwn(build, 'offlinePackager'))
  const expectedInputs =
    product === 'crm'
      ? crmInputs
      : [
          'app.contract',
          'app.json',
          'app.ts',
          'ui.contract',
          'controls.contract',
          ...sources,
          dir + 'module.contract',
          ...(account
            ? ['Authorization', 'Database', 'Deployment', 'Host'].map(
                name => dir + 'android/' + name + '.kt'
              )
            : []),
          dir + 'android/PilotStore.kt',
          dir +
            'android/' +
            (product === 'todos' ? 'TodoStore' : 'Notebook') +
            '.kt',
          dir + 'android/sqlite-bundled-android-2.6.2.aar',
          dir + 'android/sqlite-android-2.6.2.aar',
          dir + 'android/annotation-jvm-1.9.1.jar'
        ]
  assert.equal(
    build.inputs.length,
    expectedInputs.length,
    'Unexpected Android source count'
  )
  checkFiles(build.inputs, expectedInputs, false)
  checkEntries(build.entries, product)
  assert.equal(
    androidDigest(build),
    digest,
    'Report digest does not match its contents'
  )
}

const compare = (commit, pair, hosted, savedLab, products = pilots) => {
  assert.match(commit, /^[a-f0-9]{40}$/)
  assert.equal(pair.length, 2)
  const ids = new Set()
  const runners = new Set()
  const packages = new Set()
  const base = pair[0].todos
  const summaries = {}
  for (const [i, group] of pair.entries()) {
    assert.deepEqual(Object.keys(group).sort(), products.toSorted())
    const slot = slots[i]
    for (const product of products) {
      const report = group[product]
      checkBuild(report, product, commit, slot, savedLab)
      assert.deepEqual(
        report.run,
        hosted
          ? runInfo(hosted, slot, commit, 'android')
          : { ...base.run, slot }
      )
      assert.equal(report.runner, group.todos.runner)
      assert.deepEqual(
        report.build.tools,
        base.build.tools,
        'Android toolchains differ'
      )
      ids.add(report.buildId)
      runners.add(report.runner)
      packages.add(report.apk)
      const original = pair[0][product]
      assert.deepEqual(
        report.build.inputs,
        original.build.inputs,
        product + ' source inputs differ'
      )
      assert.deepEqual(
        report.build.entries,
        original.build.entries,
        product + ' APK members differ'
      )
      assert.deepEqual(report.build, original.build)
      summaries[product] = report.digest
    }
  }
  assert.equal(
    ids.size,
    products.length * 2,
    'Expected distinct individual builds'
  )
  assert.equal(runners.size, 2, 'Expected two independent runners')
  assert.equal(
    packages.size,
    products.length * 2,
    'Expected distinct disposable APKs'
  )
  return summaries
}

export const compareAndroid = (commit, pair, hosted, scope = hosted ?? {}) =>
  compare(commit, pair, hosted, false, selected(scope))

// vx-bot/NOTE: Historical loopback builds are for offline review only. Never infer this mode from missing account evidence.
export const compareSavedLabAndroid = (commit, pair) =>
  compare(commit, pair, undefined, true)

if (import.meta.main) {
  const savedLab = process.argv[2] === '--saved-lab'
  const [commit, ...files] = process.argv.slice(savedLab ? 3 : 2)
  const hosted = process.env.GITHUB_ACTIONS === 'true'
  assert(!(hosted && savedLab), 'Hosted checks require the standalone provider')
  const products = savedLab ? pilots : selected(process.env)
  assert.equal(files.length, hosted ? 0 : products.length * 2)
  const groups = slots.map(slot =>
    Object.fromEntries(
      products.map(product => {
        if (hosted)
          return [
            product,
            JSON.parse(process.env[(slot + '_' + product).toUpperCase()])
          ]
        const path = files.shift()
        assert(lstatSync(path).isFile() && lstatSync(path).size <= 128 * 1024)
        const bytes = readFileSync(path, 'utf8')
        const report = JSON.parse(bytes)
        assert.equal(bytes, serializeReport(report))
        return [product, report]
      })
    )
  )
  const summary = savedLab
    ? compareSavedLabAndroid(commit, groups)
    : compareAndroid(
        commit,
        groups,
        hosted ? process.env : undefined,
        process.env
      )
  console.log(
    savedLab
      ? 'Matched historical lab Android payloads at'
      : 'Matched standalone Android release-profile payloads at',
    commit
  )
  for (const [product, digest] of Object.entries(summary))
    console.log(product, digest)
  for (const group of groups)
    for (const report of Object.values(group))
      console.log(
        report.run.slot,
        report.product,
        'report SHA-256',
        hash(serializeReport(report))
      )
}
