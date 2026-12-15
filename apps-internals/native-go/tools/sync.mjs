import assert from 'node:assert/strict'
import {
  closeSync,
  constants,
  fstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'

import { fields } from './catalog.mjs'
import { hash, home, pin, products } from './previews.mjs'

const maxInput = 512 * 1024
const productPath = project =>
  relative(resolve(home, '../..'), products[project])
export const inputs = project => {
  assert(Object.hasOwn(products, project), 'Unsupported preview project')
  return fields(
    project,
    products[project],
    '../'.repeat(productPath(project).split(sep).length)
  )
}
const readInput = (source, path) => {
  const file = resolve(source, path)
  assert(realpathSync(file) === file, 'Linked preview inputs are not allowed')
  const fd = openSync(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
  )
  try {
    const info = fstatSync(fd)
    assert(
      info.isFile() && info.size <= maxInput,
      'Expected a regular text input up to 512 KiB'
    )
    const bytes = readFileSync(fd)
    assert(bytes.length <= maxInput && !bytes.includes(0), 'Unsupported input')
    return bytes
  } finally {
    closeSync(fd)
  }
}
const configFiles = ['app.json', 'tsconfig.json']

export const heartbeatMs = 5000

// vx-bot/NOTE: A partition can leave the input pipe open after the developer has lost access.
export const watchWorkspace = (input, stop) => {
  let timer
  const renew = () => {
    clearTimeout(timer)
    timer = setTimeout(stop, 6 * heartbeatMs)
  }
  input.on('line', renew)
  renew()
  return () => {
    clearTimeout(timer)
    input.off('line', renew)
  }
}

export const describe = (project, source = products[project]) => {
  inputs(project)
  const config = configFiles.map(path => hash(readInput(source, path)))
  return { protocol: 3, project, exact: pin, config }
}

// vx-bot/NOTE: Only send changed source contents. The trusted worker supplies every path and both config files.
export const changes = (project, source = products[project], previous = {}) => {
  const entries = Object.entries(inputs(project))
  const files = {},
    digests = {}
  for (const [key, path] of entries) {
    const bytes = readInput(source, path)
    digests[key] = hash(bytes)
    if (previous[key] !== digests[key]) files[key] = bytes.toString('base64')
  }
  return Object.keys(files).length ? { files, digests } : null
}

export const workspace = description => {
  const { project } = description
  assert.deepEqual(
    describe(project),
    description,
    'Native configuration mismatch. Use a matching worker and client.'
  )
  const allowed = inputs(project)
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'vx-preview-src-'))
  const source = join(dir, productPath(project))
  const close = () => rmSync(dir, { recursive: true, force: true })
  try {
    mkdirSync(source, { recursive: true, mode: 0o700 })
    for (const file of configFiles)
      writeFileSync(join(source, file), readInput(products[project], file), {
        mode: 0o600
      })
    assert.deepEqual(describe(project, source), description)
  } catch (error) {
    close()
    throw error
  }
  let sequence = 0
  const apply = packet => {
    const { files, digests, revision } = packet
    assert.equal(revision, sequence + 1, 'Out-of-order source packet')
    assert.deepEqual(Object.keys(digests).sort(), Object.keys(allowed).sort())
    assert(
      Object.keys(files).length > 0 &&
        Object.keys(files).every(key => Object.hasOwn(allowed, key)),
      'Undeclared source field'
    )
    const edits = []
    for (const [key, path] of Object.entries(allowed)) {
      const changed = Object.hasOwn(files, key)
      assert(changed || sequence > 0, 'Incomplete initial source snapshot')
      if (changed)
        assert(
          typeof files[key] === 'string' &&
            files[key].length <= Math.ceil(maxInput / 3) * 4,
          'Invalid source encoding'
        )
      const bytes = changed
        ? Buffer.from(files[key], 'base64')
        : readInput(source, path)
      assert(
        (!changed || bytes.toString('base64') === files[key]) &&
          bytes.length <= maxInput &&
          !bytes.includes(0) &&
          hash(bytes) === digests[key],
        'Invalid source payload'
      )
      if (changed) edits.push([resolve(source, path), bytes])
    }
    for (const [path, bytes] of edits) {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
      writeFileSync(path, bytes, { mode: 0o600 })
    }
    sequence = revision
  }
  return { source, apply, close }
}
