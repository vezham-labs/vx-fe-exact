import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { verifySymbols } from './exact3-symbols.mjs'

test(
  'match real arm64 symbols to the final executable and reject a different build',
  {
    skip: process.platform !== 'darwin' || process.arch !== 'arm64'
  },
  t => {
    const dir = mkdtempSync(join(tmpdir(), 'exact3-symbols-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const app = join(dir, 'ConnectedTodos')
    const src = join(dir, 'example.c')
    const stem = 'ConnectedTodos-0123456789ab'
    const folder = join(dir, 'symbols')
    const archive = join(dir, stem + '.dSYM.zip')
    const build = code => {
      writeFileSync(src, 'int main(void) { return ' + code + '; }\n')
      const obj = join(dir, 'example.o')
      execFileSync('xcrun', [
        'clang',
        '-arch',
        'arm64',
        '-g',
        '-c',
        src,
        '-o',
        obj
      ])
      execFileSync('xcrun', ['clang', '-arch', 'arm64', obj, '-o', app])
    }
    build(1)
    mkdirSync(folder)
    const dsym = join(folder, stem + '.app.dSYM')
    execFileSync('xcrun', ['dsymutil', app, '-o', dsym])
    execFileSync('/usr/bin/ditto', ['-c', '-k', folder, archive])
    execFileSync('xcrun', ['strip', '-S', '-x', app])
    assert.match(verifySymbols(app, archive, dir), /^[0-9A-F-]{36}$/)
    build(2)
    assert.throws(() => verifySymbols(app, archive, dir), /another executable/)
    const member = join(dsym, 'Contents/Resources/DWARF/ConnectedTodos')
    rmSync(archive)
    rmSync(member)
    copyFileSync(app, member)
    execFileSync('/usr/bin/ditto', ['-c', '-k', folder, archive])
    assert.throws(() => verifySymbols(app, archive, dir), /Missing debug info/)
    assert(!readdirSync(dir).some(path => path.startsWith('symbols-')))
  }
)
