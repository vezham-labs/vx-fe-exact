import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'

import { packageBundle } from '../../../../vx/tools/native-kit/simulator-tools.mjs'

const root = resolve(import.meta.dirname, '../../../..')
const directory = 'apps/todos-native/exact3/connected/'
const archiveFiles = [
  'packages/vx/products/todos/src/connected.ts',
  'vx/tools/native-kit/workspace-fixture.mjs',
  ...['lab', 'migrate', 'recovery', 'mobile-session'].map(
    name => directory + name + '.mjs'
  )
]
const sha = path =>
  createHash('sha256').update(readFileSync(path)).digest('hex')

const verifyPackage = (staging, files) => {
  const names = execFileSync('/usr/bin/unzip', ['-Z1', 'lab.zip'], {
    cwd: staging,
    env: { LC_ALL: 'C' },
    encoding: 'utf8'
  })
  const expected = new Set(['todos-lab/'])
  for (const name of files) {
    const path = 'todos-lab/' + name
    expected.add(path)
    for (let dir = dirname(path); dir !== '.'; dir = dirname(dir))
      expected.add(dir + '/')
  }
  assert.deepEqual(names.trim().split('\n').sort(), Array.from(expected).sort())
}

// vx-bot/NOTE: This private companion never goes into the mobile artifact. No generated data or environment files are included.
export const packLab = (dir, binary) => {
  assert(binary && isAbsolute(binary), 'Use an absolute TODO_API_BIN path')
  assert(lstatSync(binary).isFile())
  const arch = execFileSync('xcrun', ['lipo', '-archs', binary], {
    encoding: 'utf8'
  })
  assert(
    arch.trim().split(/\s+/).includes('arm64'),
    'Expected an Apple silicon Go fixture'
  )
  const file = join(dir, 'todos-lab.zip')
  const staging = mkdtempSync(join(dir, 'sources-'))
  const content = join(staging, 'todos-lab')
  const archive = join(staging, 'lab.zip')
  const service = directory + 'todo-api'
  const files = [...archiveFiles, service]
  try {
    for (const name of files) {
      const destination = join(content, name)
      mkdirSync(dirname(destination), { recursive: true, mode: 0o700 })
      const source = name === service ? binary : join(root, name)
      assert(lstatSync(source).isFile())
      copyFileSync(source, destination)
      chmodSync(destination, name === service ? 0o700 : 0o600)
      assert.equal(sha(destination), sha(source))
    }
    packageBundle(content, archive)
    chmodSync(archive, 0o600)
    verifyPackage(staging, files)
    linkSync(archive, file)
    return { file, sha256: sha(file), api: sha(join(content, service)) }
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  process.umask(0o077)
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'vx-private-todos-')))
  try {
    console.log(JSON.stringify(packLab(dir, process.env.TODO_API_BIN), null, 2))
  } catch (error) {
    rmSync(dir, { recursive: true, force: true })
    throw error
  }
}
