import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { closeSync, linkSync, mkdtempSync, openSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'

import { releaseApps } from '../native-kit/exact3-payload.mjs'

const uuid = file => {
  const text = execFileSync('/usr/bin/dwarfdump', ['--uuid', file], {
    encoding: 'utf8'
  }).trim()
  const match =
    /^UUID: ([0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}) \(arm64\) .+$/i.exec(
      text
    )
  assert(match, 'Expected one arm64 UUID in ' + basename(file))
  return match[1].toUpperCase()
}

// vx-bot/NOTE: Exact packages the dSYM before stripping the executable. Check the archived bytes against the final binary.
export const verifySymbols = (product, binary, archive, scratch) => {
  assert(Object.hasOwn(releaseApps, product), 'Unknown release product')
  const { executable: name } = releaseApps[product]
  assert.match(name, /^[A-Za-z][A-Za-z0-9]*$/)
  assert.equal(basename(binary), name, 'Unexpected product executable')
  const file = basename(archive)
  assert.match(file, /^[A-Za-z][A-Za-z0-9]*-[0-9a-f]{12}\.dSYM\.zip$/)
  const stem = basename(file, '.dSYM.zip')
  assert.equal(stem.slice(0, -13), name, 'Unexpected product symbols')
  const member = stem + '.app.dSYM/Contents/Resources/DWARF/' + name
  const dir = mkdtempSync(join(scratch, 'symbols-'))
  try {
    // vx-bot/NOTE: Run unzip against one fixed filename inside a new private directory. Read one expected member and never extract archive paths.
    linkSync(archive, join(dir, 'symbols.zip'))
    const contents = execFileSync('/usr/bin/unzip', ['-Z1', 'symbols.zip'], {
      cwd: dir,
      encoding: 'utf8'
    }).split('\n')
    assert.equal(
      contents.filter(file => file === member).length,
      1,
      'Missing or duplicate application symbols'
    )
    const dwarf = join(dir, 'symbols.dwarf')
    const dest = openSync(dwarf, 'wx', 0o600)
    try {
      execFileSync('/usr/bin/unzip', ['-p', 'symbols.zip', member], {
        cwd: dir,
        stdio: ['ignore', dest, 'pipe']
      })
    } finally {
      closeSync(dest)
    }
    const id = uuid(binary)
    assert.equal(uuid(dwarf), id, 'Archive belongs to another executable')
    const sections = execFileSync('/usr/bin/size', ['-m', dwarf], {
      encoding: 'utf8'
    })
    assert.match(
      sections,
      /Section __debug_info: [1-9][0-9]*/,
      'Missing debug info'
    )
    assert.match(
      sections,
      /Section __debug_line: [1-9][0-9]*/,
      'Missing line table'
    )
    return id
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
