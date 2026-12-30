import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const verbs = new Map([
  ['dev', 'dev'],
  ['dev --mac', 'dev'],
  ['preview', 'dev'],
  ['mac', 'build-mac'],
  ['build macos', 'build-mac'],
  ['mac --run', 'mac'],
  ['run macos', 'mac'],
  ['check', 'check-native'],
  ['check macos', 'check-native'],
  ['check web', 'check-web'],
  ['test macos', 'test-mac'],
  ['test web', 'test-web'],
  ['verify', 'test-mac'],
  ['test ios', 'test-ios'],
  ['test android', 'test-android'],
  ['check ios', 'check-ios'],
  ['check android', 'check-android'],
  ['verify ios', 'test-ios'],
  ['verify android', 'test-android']
])

export const launch = (dir, args) => {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const allowed = task => Object.hasOwn(pkg.scripts, task)
  const commands = [...verbs].filter(([, task]) => allowed(task))
  if (!args.length || ['--help', 'help', '-h'].includes(args[0])) {
    console.log(pkg.name + ' · Exact 3')
    for (const [verb, task] of commands)
      console.log(
        '  ./exact.mjs ' +
          verb +
          '   (pnpm nx run ' +
          pkg.name +
          ':' +
          task +
          ')'
      )
    console.log(
      'Mobile builds run on CI. Use the native handbook for pairing and rollback.'
    )
    return
  }
  const task = verbs.get(args.join(' '))
  assert(
    task && allowed(task),
    'Unknown Exact 3 command. See ./exact.mjs --help.'
  )
  const child = spawnSync('pnpm', ['run', task], { cwd: dir, stdio: 'inherit' })
  if (child.error) throw child.error
  process.exitCode = child.status ?? 1
}
