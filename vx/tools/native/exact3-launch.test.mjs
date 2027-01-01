import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

import { macCatalog } from '../../../apps-internals/native-go/tools/exact3/projects.mjs'
import { dispatch } from './exact3-dispatch.mjs'

const root = resolve(import.meta.dirname, '../../..')
const head = 'a'.repeat(40)
const text = file => readFileSync(join(root, file), 'utf8')
for (const key of ['todos', 'notes', 'reminders', 'native-go']) {
  const host = key === 'native-go'
  const dir = host ? 'apps-internals/native-go' : 'apps/' + key + '-native'
  const pkg = JSON.parse(text(dir + '/package.json'))
  test(
    key + ' uses the Exact 3 launcher without retired runtime entry points',
    () => {
      assert(pkg.nx.tags.includes('exact:3'))
      const env = {
        ...process.env,
        EXACT: '/no-old-checkout',
        EXACT3: '/no-compiler-needed-for-help'
      }
      const script = join(root, dir, 'exact.mjs')
      const help = execFileSync(process.execPath, [script, '--help'], {
        encoding: 'utf8',
        env
      })
      assert(help.includes(pkg.name + ' · Exact 3'))
      assert(!help.includes('exact2-'))
      const old = spawnSync(process.execPath, [script, 'update'], {
        env,
        encoding: 'utf8'
      })
      assert.notEqual(old.status, 0)
      assert.match(old.stderr, /Unknown Exact 3 command/)
      for (const target of [
        'dev',
        'mac',
        'build-mac',
        'test-mac',
        'check-native',
        'check-android',
        'check-ios',
        ...(host ? [] : ['test-web'])
      ]) {
        assert.match(pkg.scripts[target], /exact3[/-]/)
        assert.equal(pkg.nx.targets[target].cache, false)
      }
      assert.equal(existsSync(join(root, dir, 'exact2.mjs')), false)
      for (const name of [
        ...Object.keys(pkg.scripts),
        ...Object.keys(pkg.nx.targets)
      ])
        assert(!name.startsWith('exact2-'), name)
      for (const command of Object.values(pkg.scripts))
        assert.doesNotMatch(
          command,
          /exact2\.mjs|\.\/exact\.mjs|tools\/(dev|preview|build|run)\.mjs/
        )
      if (!host) assert.equal(macCatalog().path(key), join(root, dir))
    }
  )
}
test('iOS launchers prepare a manual Xcode Cloud build without a GitHub dispatch', () => {
  for (const key of ['todos', 'notes', 'native-go']) {
    const plan = dispatch(key, 'ios', head)
    const host = key === 'native-go'
    assert.equal(plan.provider, 'xcode-cloud')
    assert.equal(plan.status, 'manual-start-required')
    assert.equal(plan.project, 'ConnectedTodos')
    assert.equal(plan.branch, 'timeline')
    assert.equal(
      plan.workflow,
      host
        ? 'Vezham Native Go unsigned upgrade'
        : 'Exact 3 private native recovery'
    )
    assert.deepEqual(plan.environment, {
      VX_REVIEWED_COMMIT: head,
      ...(host ? { VX_XCODE_NATIVE_GO: '1' } : { VX_XCODE_RECOVERY: '1' })
    })
    assert.deepEqual(plan.unset, [
      'VX_XCODE_INCLUDE_IOS',
      host ? 'VX_XCODE_RECOVERY' : 'VX_XCODE_NATIVE_GO'
    ])
    assert(!Object.hasOwn(plan, 'args'))
  }
})

test('Android dispatch pins the product, workflow and commit without signing', () => {
  for (const key of ['todos', 'notes', 'native-go']) {
    const { provider, args } = dispatch(key, 'android', head)
    assert.equal(provider, 'github')
    assert.deepEqual(args.slice(0, 9), [
      'workflow',
      'run',
      key === 'native-go' ? 'exact3-native-go.yml' : 'exact3-mobile-lab.yml',
      '--repo',
      'vezham-labs/vx-fe-exact',
      '--ref',
      'timeline',
      '-f',
      'commit=' + head
    ])
    assert.deepEqual(
      args.slice(9),
      key === 'native-go'
        ? []
        : ['-f', 'product=' + key, '-f', 'target=android']
    )
  }
  for (const bad of [
    ['todos', 'device', head],
    ['reminders', 'ios', head],
    ['native-go', 'ios', 'main']
  ])
    assert.throws(() => dispatch(...bad))
})

test('Reminders paginates after search and preserves the last page after a deletion', async () => {
  const { visibleReminders } =
    await import('../../../apps/reminders-native/exact3/app.ts')
  const rows = Array.from({ length: 101 }, (_, id) => ({
    id: String(id),
    title: 'Reminder ' + id,
    note: id === 100 ? 'LAST' : '',
    done: id === 0,
    day: '2025-01-01',
    time: '',
    daily: false,
    version: 1,
    next: ''
  }))
  const read = (items, query, start) =>
    visibleReminders(items, query, false, start, 0, Date.UTC(2026, 0, 1))
  const first = read(rows, '', 0)
  assert.equal(first.rows.length, 50)
  assert.equal(first.more, true)
  assert.equal(first.late, 100)
  assert(!first.rows[0].due)
  assert.deepEqual(
    read(rows, 'last', 0).rows.map(r => r.id),
    ['100']
  )
  assert.deepEqual(
    read(rows, '', 100).rows.map(r => r.id),
    ['100']
  )
  assert.equal(read(rows.slice(0, 100), '', 100).first, 50)
  assert.equal(read(rows, '', 50).rows[0].id, '50')
})

test('handbook commands point to existing native targets and configurations', () => {
  const projects = new Map()
  for (const dir of [
    'apps-internals/native-go',
    'apps/todos-native',
    'apps/notes-native',
    'apps/reminders-native',
    'apps/crm-native',
    'packages/vx/native'
  ]) {
    const pkg = JSON.parse(text(dir + '/package.json'))
    projects.set(pkg.name, pkg)
  }
  const folder = 'vx/handbooks/native'
  const seen = new Set()
  for (const file of readdirSync(join(root, folder), { recursive: true })) {
    if (!file.endsWith('.md')) continue
    const commands = text(folder + '/' + file).matchAll(
      /\bnx run ([\w@/-]+):([\w-]+)(?::([\w-]+))?/g
    )
    for (const [command, project, target, configuration] of commands) {
      const pkg = projects.get(project)
      if (!pkg) continue
      const label = file + ' · ' + command
      assert(
        Object.hasOwn(pkg.scripts, target) ||
          Object.hasOwn(pkg.nx.targets, target),
        label
      )
      if (configuration)
        assert(
          Object.hasOwn(
            pkg.nx.targets[target]?.configurations ?? {},
            configuration
          ),
          label
        )
      seen.add(project)
    }
  }
  assert.deepEqual(seen, new Set(projects.keys()))
})
