import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import { readDatabase } from '../../../../apps/todos-native/exact3/connected/migrate.mjs'

export const dataFolder = root =>
  join(root, 'app.vezham.todos.exact3.connected')

export const storeFile = (
  root,
  { issuer, origin, client },
  account,
  workspace = 'north'
) => {
  const id = createHash('sha256')
    .update([issuer, origin, client, account, workspace].join('\n'))
    .digest('hex')
  return join(dataFolder(root), id, 'todos.sqlite')
}

export const verifyStores = (root, fixture, scopes) => {
  const base = dataFolder(root)
  assert.equal(lstatSync(base).mode & 0o777, 0o700)
  const paths = scopes.map(([account, workspace]) =>
    storeFile(root, fixture, account, workspace)
  )
  const files = readdirSync(base).map(name => {
    assert.match(name, /^[a-f0-9]{64}$/)
    const dir = join(base, name)
    assert.equal(lstatSync(dir).mode & 0o777, 0o700)
    assert.deepEqual(readdirSync(dir), ['todos.sqlite'])
    return join(dir, 'todos.sqlite')
  })
  assert.deepEqual(files.sort(), [...paths].sort())
  for (const [index, file] of paths.entries()) {
    const stat = lstatSync(file)
    assert(stat.isFile() && stat.nlink === 1)
    assert.equal(stat.mode & 0o777, 0o600)
    const { version, entries } = readDatabase(file)
    assert.equal(version, 2)
    assert(entries.length <= 1)
    for (const row of entries)
      assert.equal(row.id, JSON.stringify(scopes[index]))
    fixture.checkPublic(readFileSync(file))
  }
}
