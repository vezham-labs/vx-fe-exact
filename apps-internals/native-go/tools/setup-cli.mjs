import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'

import { nativeCli } from '../../../vx/tools/native-kit/exact3-runtime.mjs'

const commit = 'ccb36da030eb92e65756affad62df98fa144d8b4'
const repository = 'https://github.com/vezham-labs/vx-fe-cli.git'

// vx-bot/NOTE: Fetch immutable Git objects and copy regular plugin files only.
// Never check out the CLI repository or run its install and release scripts.
const fetchPlugin = (gitDir, stage) => {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' }
  for (const key of [
    'GIT_DIR',
    'GIT_INDEX_FILE',
    'GIT_WORK_TREE',
    'GIT_COMMON_DIR',
    'GIT_OBJECT_DIRECTORY',
    'GIT_ALTERNATE_OBJECT_DIRECTORIES'
  ])
    delete env[key]
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: gitDir,
      timeout: 120000,
      env
    })
  git('init', '--quiet', '--bare')
  git('fetch', '--no-tags', '--quiet', '--depth=1', repository, commit)
  assert.equal(git('rev-parse', 'FETCH_HEAD').toString().trim(), commit)
  const entries = git('ls-tree', '-rz', commit + ':packages/cli/native')
    .toString()
    .split('\0')
  for (const item of entries.filter(Boolean)) {
    const [metadata, name] = item.split('\t')
    if (name.startsWith('test/')) continue
    const [mode, type, object] = metadata.split(' ')
    assert(mode === '100644' && type === 'blob')
    const path = resolve(stage, name)
    assert(dirname(path) === stage || dirname(path).startsWith(stage + sep))
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, git('cat-file', 'blob', object), { flag: 'wx' })
  }
}

export const setupCli = (workspace, fetchFiles = fetchPlugin) => {
  const scope = join(realpathSync(workspace), 'node_modules/@vx-cli')
  assert.equal(
    realpathSync(scope),
    scope,
    'Install the locked frontend dependencies first'
  )
  const dest = join(scope, 'native')
  const current = lstatSync(dest, { throwIfNoEntry: false })
  assert(
    !current || current.isDirectory(),
    'Existing CLI link left untouched. Use native-go:doctor to check it.'
  )
  const tmp = mkdtempSync(join(scope, '.setup-native-'))
  try {
    const stage = join(tmp, 'package')
    mkdirSync(stage)
    fetchFiles(tmp, stage)
    const pkg = JSON.parse(readFileSync(join(stage, 'package.json'), 'utf8'))
    assert.equal(pkg.name, '@vx-cli/native')
    assert.equal(pkg.version, nativeCli)
    const { generators } = JSON.parse(
      readFileSync(join(stage, 'generators.json'), 'utf8')
    )
    for (const key of ['application', 'register', 'migrate']) {
      const { factory, schema } = generators[key]
      for (const file of [factory, schema])
        assert(lstatSync(join(stage, file)).isFile())
    }
    if (current) {
      const list = dir => readdirSync(dir, { recursive: true }).sort()
      assert.deepEqual(
        list(dest),
        list(stage),
        'Different CLI installation left untouched'
      )
      for (const file of list(stage)) {
        const source = join(stage, file)
        const target = join(dest, file)
        assert(!lstatSync(target).isSymbolicLink())
        if (lstatSync(source).isFile())
          assert(
            readFileSync(target).equals(readFileSync(source)),
            'Different CLI file left untouched: ' + file
          )
      }
    } else renameSync(stage, dest)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
  return commit
}

if (import.meta.main)
  console.log(
    'Verified @vx-cli/native',
    nativeCli,
    setupCli(resolve(import.meta.dirname, '../../..'))
  )
