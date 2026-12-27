import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export const probeMac = dir => {
  const build = join(dir, '.exact/build/macos')
  const apps = readdirSync(build).filter(name => name.endsWith('.app'))
  assert.equal(apps.length, 1)
  const bundle = join(build, apps[0])
  execFileSync('codesign', ['--verify', '--deep', '--strict', bundle])
  const info = join(bundle, 'Contents/Info.plist')
  const read = key =>
    execFileSync('plutil', ['-extract', key, 'raw', '-o', '-', info], {
      encoding: 'utf8'
    }).trim()
  assert.equal(read('CFBundleIdentifier'), 'app.vezham.todos.exact3')
  const binary = join(bundle, 'Contents/MacOS', read('CFBundleExecutable'))
  const results = mkdtempSync(join(dir, 'probes-'))
  const check = (name, steps, present, absent = []) => {
    const path = join(results, name + '.json')
    execFileSync(
      binary,
      [
        '--exact-background',
        '--exact-settings-dir',
        join(results, name),
        '--exact-probe',
        path,
        '--exact-exit-after-probe',
        '--exact-snapshot-png',
        join(results, name + '.png'),
        '--exact-script',
        steps.join(';')
      ],
      { stdio: 'inherit', timeout: 45000 }
    )
    const report = JSON.parse(readFileSync(path, 'utf8'))
    assert.deepEqual(report.script.missed, [])
    assert.equal(report.script.steps, steps.length)
    assert.deepEqual(report.transport.violations, [])
    const displayed = new Set(report.texts)
    for (const text of present)
      assert(displayed.has(text), name + ' missing ' + text)
    for (const text of absent)
      assert(!displayed.has(text), name + ' unexpectedly kept ' + text)
    console.log('PASS AppKit', name)
    return report
  }
  const add = [
    'type:new-todo:  Buy milk  ',
    'press:add',
    'wait-for:edit-1:5000',
    'type:new-todo:Walk the dog',
    'submit:new-todo',
    'wait-for:edit-2:5000'
  ]
  const mixed = [
    ...add,
    'toggle:toggle-1',
    'wait-for:completed:5000',
    'press:edit-1',
    'wait-for:edit-title:5000',
    'type:edit-title:  Buy oat milk  ',
    'press:save-edit',
    'wait-for:new-todo:5000',
    'wait:200'
  ]
  const reopen = [
    ...mixed,
    'resize:390:640',
    'press:edit-2',
    'type:edit-title:Cancelled',
    'press:cancel-edit',
    'toggle:toggle-1',
    'wait:250'
  ]
  const shortcut = check(
    'shortcut',
    ['shortcut:Meta+N', 'wait:200'],
    ['0 items left']
  )
  assert.equal(shortcut.focused_test_id, 'new-todo')
  check(
    'empty',
    ['type:new-todo:   ', 'submit:new-todo', 'wait:200'],
    ['0 items left', 'Your list is clear. Add a task to get started.']
  )
  const split = check(
    'split',
    mixed,
    ['Buy oat milk', 'Walk the dog', '1 item left', 'To do', 'Completed'],
    ['Buy milk']
  )
  assert.equal(split.script.scroll_views, 2)
  const compact = check(
    'compact',
    reopen,
    ['Buy oat milk', 'Walk the dog', '2 items left'],
    ['Completed', 'Cancelled']
  )
  assert.equal(compact.script.scroll_views, 1)
  check(
    'delete',
    [
      ...reopen,
      'press:remove-1',
      'wait:200',
      'press:remove-2',
      'wait-for:empty:5000'
    ],
    ['0 items left'],
    ['Buy oat milk', 'Walk the dog']
  )
  console.log('Mac probe reports', results)
}
