import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { parse } from 'yaml'

import { crmInputs } from '../native-kit/cohort.mjs'
import { kitRevision } from '../native-kit/exact3-kit.mjs'
import { checkSampleRef, validateAndroid } from '../native-kit/exact3-lab.mjs'
import { apps, hash } from '../native-kit/exact3-payload.mjs'
import { accountBinding, verifyAccountDex } from './android-account.mjs'
import { releaseArgs } from './exact3-android-build.mjs'
import {
  androidAccountSchema,
  androidDigest,
  androidEntries,
  androidRehearsal,
  compareAndroid,
  compareSavedLabAndroid
} from './exact3-android-evidence.mjs'
import { offlineDigest } from './exact3-android-offline.mjs'

const sha = '1'.repeat(40)
const env = {
  GITHUB_REPOSITORY: 'vezham-labs/vx-fe-exact',
  GITHUB_REF: 'refs/heads/timeline',
  GITHUB_RUN_ID: '123',
  GITHUB_RUN_ATTEMPT: '1',
  GITHUB_SHA: sha
}
test('only the pinned manual Android comparison may sample the upgrade branch', () => {
  const branch = 'refs/heads/upgrade/exact3-2027-01'
  const run = {
    GITHUB_REF: branch,
    GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_WORKFLOW_REF:
      env.GITHUB_REPOSITORY +
      '/.github/workflows/exact3-android-compare.yml@' +
      branch,
    GITHUB_WORKFLOW_SHA: sha
  }
  checkSampleRef(run, 'android', sha)
  for (const delta of [
    { GITHUB_REF: branch + '-other' },
    { GITHUB_WORKFLOW_REF: 'other' },
    { GITHUB_EVENT_NAME: 'push' },
    { GITHUB_WORKFLOW_SHA: '2'.repeat(40) }
  ])
    assert.throws(() => checkSampleRef({ ...run, ...delta }, 'android', sha))
  for (const target of ['ios', 'macos', 'web', undefined])
    assert.throws(() => checkSampleRef(run, target, sha))
})
const members = [
  'AndroidManifest.xml',
  'resources.arsc',
  'assets/ExactModules.json',
  'assets/app.plan',
  'assets/app.ibc',
  'classes.dex',
  'lib/arm64-v8a/libexact_android.so',
  'lib/arm64-v8a/libsqliteJni.so'
]
const file = name => ({ file: name, mode: 420, size: 42, sha256: hash(name) })
const tools = {
  exact: kitRevision,
  node: 'v24.20.0',
  rust: 'rustc 1.100.1 (example)',
  bun: '1.4.5',
  java: 'javac 21.0.1',
  ndk: '27.1.12297006',
  platform: 'android-37.2',
  buildTools: '37.0.0',
  ...Object.fromEntries(
    [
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
    ].map(k => [k, hash(k)])
  )
}
const sample = (slot, product) => {
  const todos = product === 'todos'
  const module = todos ? 'modules/todo-store/' : 'modules/notebook/'
  const android = module + 'android/'
  const build = {
    profile: 'release',
    cleartext: false,
    bundle: apps[product].id,
    abi: 'arm64-v8a',
    tools: { ...tools },
    ...(todos
      ? {
          account: {
            settings: { ...androidRehearsal },
            implementation: hash('provider'),
            enter: androidAccountSchema
          }
        }
      : {}),
    inputs: [
      'app.ts',
      'app.json',
      'app.contract',
      'ui.contract',
      'controls.contract',
      ...(todos
        ? ['workspace.ts', 'connected.ts']
        : ['notes.ts', 'preview.contract']),
      module + 'module.contract',
      ...(todos
        ? ['Authorization', 'Deployment', 'Database', 'Host'].map(
            name => android + name + '.kt'
          )
        : []),
      android + 'PilotStore.kt',
      android + (todos ? 'TodoStore' : 'Notebook') + '.kt',
      android + 'sqlite-bundled-android-2.6.2.aar',
      android + 'annotation-jvm-1.9.1.jar',
      android + 'sqlite-android-2.6.2.aar'
    ].map(file),
    entries: members.map(f => ({ ...file(f), method: 0 }))
  }
  return {
    run: { repository: env.GITHUB_REPOSITORY, slot, id: '123', attempt: '1' },
    product,
    commit: sha,
    runner: hash(slot),
    buildId: randomUUID(),
    apk: hash(slot + product),
    build,
    digest: androidDigest(build)
  }
}
const pair = () =>
  ['first', 'second'].map(slot => ({
    todos: sample(slot, 'todos'),
    notes: sample(slot, 'notes')
  }))
test('the release-profile APK has no lab network flag, debug attribute or local origin', () => {
  const args = releaseArgs('todos', 'source', 'output')
  assert.deepEqual(args, [
    'android/hybrid/build.sh',
    'source',
    '--out',
    'output',
    '--profile',
    'release',
    '--core',
    '--steps',
    '--abis',
    'arm64-v8a'
  ])
  assert.deepEqual(releaseArgs('notes', 'source', 'output'), args)
  assert.deepEqual(releaseArgs('crm', 'source', 'output'), [
    ...args,
    '--offline'
  ])
  for (const [name, app] of Object.entries(apps)) {
    const badging =
      "package: name='" +
      app.id +
      "'\nminSdkVersion: '31'\ntargetSdkVersion: '36'\nnative-code: 'arm64-v8a'"
    const check = (attrs, network = true) =>
      validateAndroid(
        name,
        badging,
        (network
          ? '<uses-permission android:name="android.permission.INTERNET"/>'
          : '') +
          '<application ' +
          attrs +
          '>',
        members,
        'release'
      )
    check('')
    if (name === 'todos') assert.throws(() => check('', false))
    else check('', false)
    for (const field of [
      'usesCleartextTraffic',
      'debuggable',
      'testOnly',
      'networkSecurityConfig'
    ])
      assert.throws(() => check('android:' + field + '="true"'))
  }
})
test('the APK reader includes extra resources and rejects a missing required member', () => {
  const temp = mkdtempSync(join(tmpdir(), 'vx-android-test-'))
  try {
    const path = join(temp, 'product.apk')
    const pack = rows =>
      execFileSync('python3', [
        '-I',
        '-c',
        `import sys,zipfile
with zipfile.ZipFile(sys.argv[1],"w") as f:
 for name in sys.argv[2:]:
  f.writestr(name,b"data")
`,
        path,
        ...rows
      ])
    pack([...members, 'assets/extra'])
    const entries = androidEntries(path)
    assert.equal(entries.at(-1).sha256, hash('data'))
    assert.deepEqual(
      entries.map(r => r.file),
      [...members, 'assets/extra']
    )
    pack(members.slice(1))
    assert.throws(() => androidEntries(path))
    pack([...members, '../unexpected'])
    assert.throws(() => androidEntries(path))
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})
test('both app payloads must match with four fresh builds and two independent runners', () => {
  const input = pair()
  assert.deepEqual(compareAndroid(sha, input, env), {
    todos: input[0].todos.digest,
    notes: input[0].notes.digest
  })
  assert.deepEqual(compareAndroid(sha, input), compareAndroid(sha, input, env))
  for (const change of [
    p => delete p[1].notes,
    p => p.reverse(),
    p => (p[1].notes.buildId = p[0].notes.buildId),
    p => (p[1].notes.apk = p[0].notes.apk),
    p => {
      p[1].notes.runner = p[0].notes.runner
      p[1].todos.runner = p[0].todos.runner
    },
    p => (p[1].notes.commit = '2'.repeat(40)),
    p => (p[0].todos.run.attempt = '2'),
    p => (p[1].notes.run.slot = 'first'),
    p => (p[1].notes.run.id = '124'),
    p => (p[0].notes.digest = hash('changed'))
  ]) {
    const groups = pair()
    change(groups)
    assert.throws(() => compareAndroid(sha, groups, env))
  }
  assert.throws(() =>
    compareAndroid(sha, pair(), { ...env, GITHUB_RUN_ATTEMPT: '2' })
  )
})
test('recomputed reports still reject changed code, dependencies, versions and packaging', () => {
  for (const change of [
    b => b.inputs.pop(),
    b => b.entries.reverse(),
    b => (b.entries[0].mode = 0),
    b => (b.entries[1].method = 8),
    b => (b.entries[2].sha256 = hash('changed')),
    b => b.entries.push({ ...file('assets/more'), method: 8 }),
    b => (b.tools.cargoLock = hash('changed')),
    b => (b.tools.clang = hash('other')),
    b => (b.tools.java = 'javac 21.0.2')
  ]) {
    const p = pair()
    const report = p[1].todos
    change(report.build)
    report.digest = androidDigest(report.build)
    assert.throws(() => compareAndroid(sha, p, env))
  }
  for (const change of [
    b => b.entries.push(b.entries[0]),
    b => b.entries.pop(),
    b => (b.profile = 'host-dev'),
    b => (b.cleartext = true),
    b => (b.tools.exact = 'b'.repeat(40)),
    b => b.entries.push({ ...file('assets/exact-origin.txt'), method: 0 })
  ]) {
    const p = pair()
    for (const sample of p) {
      change(sample.notes.build)
      sample.notes.digest = androidDigest(sample.notes.build)
    }
    assert.throws(() => compareAndroid(sha, p, env))
  }
})
test('the manual Android comparison publishes only the six JSON reports', () => {
  const read = name =>
    parse(
      readFileSync(
        join(
          import.meta.dirname,
          '../../../.github/workflows/exact3-android-' + name + '.yml'
        ),
        'utf8'
      )
    )
  const flow = read('compare')
  assert.deepEqual(Object.keys(flow.on), ['workflow_dispatch'])
  assert.deepEqual(flow.permissions, { contents: 'read' })
  for (const slot of ['first', 'second']) {
    assert.equal(
      flow.jobs[slot].uses,
      './.github/workflows/exact3-android-sample.yml'
    )
    assert.equal(flow.jobs[slot].with.slot, slot)
  }
  assert.deepEqual(flow.jobs.compare.needs, ['first', 'second'])
  const job = read('sample')
  assert.deepEqual(job.permissions, { contents: 'read' })
  const { steps } = job.jobs.sample
  assert.equal(steps[1].with.ref, kitRevision)
  assert.equal(steps.at(-3).run, 'bash vx/tools/native/prepare-exact3-lab.sh')
  assert.match(
    steps.at(-2).run,
    /todos android --compare\n.*notes android --compare\n.*crm android --compare/
  )
  assert.deepEqual(
    steps.at(-1).with.path.trim().split('\n'),
    ['todos', 'notes', 'crm'].map(
      p => '${{ runner.temp }}/android-${{ inputs.slot }}-' + p + '.json'
    )
  )
  for (const s of [...steps, ...flow.jobs.compare.steps])
    if (s.uses) assert.match(s.uses, /@[0-9a-f]{40}$/)
})

test('only the standalone Android Contract can describe an account build', () => {
  const app = apps.todos
  const entry = {
    target: 'android',
    grants: [],
    implementations: { [app.provider]: hash('provider') },
    surface: {
      artifact_id: app.id,
      artifact_kind: 'main-executable',
      entries: app.operations.map(symbol_name => ({
        package_id: app.provider,
        symbol_kind: 'operation',
        symbol_name,
        provider: 'default',
        slice: 'core',
        target_schema_digest: androidAccountSchema
      }))
    }
  }
  assert.deepEqual(
    accountBinding(entry),
    sample('first', 'todos').build.account
  )
  entry.surface.entries.find(
    x => x.symbol_name === 'enter'
  ).target_schema_digest = hash('lab')
  assert.throws(() => accountBinding(entry), /standalone Android sign-in/)
  assert.throws(() => accountBinding({ ...entry, target: 'ios' }))
  assert.throws(() =>
    accountBinding({
      ...entry,
      grants: [{ kind: 'capability', name: 'auth.redirect' }]
    })
  )
})

test('two matching lab reports cannot satisfy the standalone Android comparison', () => {
  const edit = change => {
    const reports = pair()
    for (const group of reports) {
      const report = group.todos
      change(report.build)
      report.digest = androidDigest(report.build)
    }
    return reports
  }
  const historical = edit(b => {
    delete b.account
    b.inputs = b.inputs.filter(
      ({ file }) => !/(Host|Authorization|Database|Deployment)\.kt$/.test(file)
    )
  })
  assert.throws(() => compareAndroid(sha, historical), /standalone/)
  assert.throws(() => compareAndroid(sha, historical, env), /standalone/)
  assert.equal(
    compareSavedLabAndroid(sha, historical).todos,
    historical[0].todos.digest
  )
  assert.throws(() => compareSavedLabAndroid(sha, pair()))
  for (const change of [
    b => delete b.account,
    b => (b.account.settings.issuer = 'http://127.0.0.1'),
    b => (b.account.settings.origin = 'https://other.example.invalid'),
    b => (b.account.settings.client = 'todos-apple'),
    b => (b.account.settings.extra = 'unexpected'),
    b => (b.account.implementation = ''),
    b => (b.account.enter = hash('lab')),
    b =>
      (b.inputs.find(e => e.file.endsWith('Host.kt')).file =
        'modules/todo-store/android/Fixture.kt'),
    b => b.inputs.push(file('credentials.json'))
  ])
    assert.throws(() => compareAndroid(sha, edit(change)))
})

test('inspect standalone markers across the APK and catch a secondary lab provider', () => {
  const temp = mkdtempSync(join(tmpdir(), 'vx-android-markers-'))
  try {
    const path = join(temp, 'sample.apk')
    const check = (extra = [], omit = '', magic = 'dex') => {
      const tags = [
        androidRehearsal.client,
        androidRehearsal.issuer,
        'androidx.browser.auth.extra.LAUNCH_AUTH_TAB',
        apps.todos.id + ':/oauth',
        'AndroidKeyStore'
      ].filter(tag => tag !== omit)
      const data = [tags, [androidRehearsal.origin, ...extra]]
      execFileSync('python3', [
        '-I',
        '-c',
        String.raw`import sys,json,zipfile
with zipfile.ZipFile(sys.argv[1],"w") as z:
 for entry in json.loads(sys.argv[2]):
  z.writestr(entry,"placeholder")
 for name,tags in zip(("classes.dex","classes2.dex"),json.loads(sys.argv[3])):
  z.writestr(name,sys.argv[4]+"\n039\0"+"\0".join(tags)+"\0")
`,
        path,
        JSON.stringify(members.filter(name => name !== 'classes.dex')),
        JSON.stringify(data),
        magic
      ])
      verifyAccountDex(path, androidEntries(path))
    }
    check()
    for (const item of [
      '/__vx/todos/session',
      'alice/north',
      'Lexact/local/todo_store/Loopback;'
    ])
      assert.throws(() => check([item]), /lab provider/)
    for (const item of [
      androidRehearsal.issuer,
      androidRehearsal.client,
      'AndroidKeyStore'
    ])
      assert.throws(() => check([], item), /markers missing/)
    assert.throws(() => check([], '', 'bad'), /bytecode/)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('stable Android verification rejects an omitted, privileged or substituted CRM build', () => {
  const groups = pair()
  const scope = { ...env, VX_STABLE_COHORT: '1' }
  assert.throws(() => compareAndroid(sha, groups, scope))
  for (const [index, g] of groups.entries()) {
    const row = sample(index ? 'second' : 'first', 'notes')
    row.product = 'crm'
    row.apk = hash('crm' + index)
    row.build.bundle = 'app.vezham.crm'
    row.build.inputs = crmInputs.map(file)
    row.build.offlinePackager = offlineDigest
    row.build.entries = row.build.entries.filter(
      e =>
        !e.file.endsWith('libsqliteJni.so') &&
        !e.file.endsWith('ExactModules.json')
    )
    row.digest = androidDigest(row.build)
    g.crm = row
  }
  assert.equal(compareAndroid(sha, groups, scope).crm, groups[0].crm.digest)
  assert.throws(() => compareAndroid(sha, groups, env))
  for (const change of [
    r => {
      r.build.bundle = 'app.vezham.crm.exact3.lab'
    },
    r => {
      r.build.account = {}
    },
    r => {
      delete r.build.offlinePackager
    },
    r => {
      r.build.offlinePackager = hash('substitution')
    },
    r => r.build.inputs.push(file('connected.ts')),
    r =>
      r.build.entries.push({
        ...file('lib/arm64-v8a/libsqliteJni.so'),
        method: 0
      })
  ]) {
    const edited = structuredClone(groups)
    for (const { crm } of edited) {
      change(crm)
      crm.digest = androidDigest(crm.build)
    }
    assert.throws(() => compareAndroid(sha, edited, scope))
  }
})

test('offline CRM rejects any Android permission on either package surface', () => {
  const badge =
    "package: name='app.vezham.crm'\nminSdkVersion: '31'\ntargetSdkVersion: '36'\nnative-code: 'arm64-v8a'"
  const files = members.filter(
    file =>
      !file.endsWith('libsqliteJni.so') && !file.endsWith('ExactModules.json')
  )
  const check = (xml, extra = '') =>
    validateAndroid(
      'crm',
      badge + extra,
      '<manifest>' + xml + '<application /></manifest>',
      files,
      'release'
    )
  check('')
  for (const name of ['INTERNET', 'ACCESS_NETWORK_STATE', 'CAMERA']) {
    const grant = 'android.permission.' + name
    assert.throws(() =>
      check('<uses-permission android:name="' + grant + '" />')
    )
    assert.throws(() => check('', "\nuses-permission: name='" + grant + "'"))
  }
  assert.throws(() =>
    check('<uses-permission-sdk-23 android:name="vendor.custom" />')
  )
})
