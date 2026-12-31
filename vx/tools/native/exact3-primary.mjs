import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { join, resolve } from 'node:path'

import { stageConnected, stageNotes } from '../native-kit/exact3-stage.mjs'
import { env, invoke } from '../native-kit/exact3.mjs'

const [key, command] = process.argv.slice(2)
const home = resolve(import.meta.dirname, '../../..')
const host = key === 'native-go'
assert(
  ['todos', 'notes', 'native-go'].includes(key) && process.argv.length === 4
)
assert(['build', 'run', 'check', 'web'].includes(command))
const project = join(
  home,
  host ? 'apps-internals/native-go' : 'apps/' + key + '-native'
)
assert.equal(project, process.cwd())
const target = command === 'web' ? 'web' : 'macos'
const output = join(project, 'target/exact3/primary')
mkdirSync(output, { recursive: true })
assert.equal(realpathSync(output), output)
const dir = mkdtempSync(join(output, 'stage-'))
const src = join(dir, 'app')
let keep = false
try {
  if (host) {
    assert.equal(target, 'macos')
    const { sources, stage } =
      await import('../../../apps-internals/native-go/tools/exact3/source.mjs')
    const files = sources('todos')
    if (command === 'build') {
      const { prepare } =
        await import('../../../apps-internals/native-go/tools/exact3/build.mjs')
      const { binary } = prepare()(src, files)
      console.log('Built Exact 3 Native Go host', binary)
      keep = true
    } else {
      assert.equal(command, 'check')
      stage(src, files)
    }
  } else {
    if (key === 'todos') stageConnected(src, target)
    else stageNotes(src, target, env)
  }
  if (!keep) {
    const { result } = invoke(src, 'check', 'check', target, '--strict')
    assert.equal(result.ok, true)
    assert.equal(result.errors, 0)
    assert.deepEqual(result.holes, [])
    console.log('PASS Exact 3 strict check', key, target)
    if (command === 'build' || command === 'run') {
      const {
        result: { bundle }
      } = invoke(src, 'build', 'build', 'macos')
      const file = realpathSync(bundle)
      assert.equal(resolve(file, '..'), join(src, '.exact/build/macos'))
      const { app } = JSON.parse(readFileSync(join(src, 'app.json'), 'utf8'))
      execFileSync('codesign', ['--verify', '--deep', '--strict', file])
      const id = execFileSync(
        'plutil',
        [
          '-extract',
          'CFBundleIdentifier',
          'raw',
          '-o',
          '-',
          join(file, 'Contents/Info.plist')
        ],
        { encoding: 'utf8' }
      ).trim()
      assert.equal(id, app.id)
      console.log('Built', file)
      keep = true
      if (command === 'run') execFileSync('open', [file])
    }
  }
} finally {
  if (!keep) rmSync(dir, { recursive: true, force: true })
}
