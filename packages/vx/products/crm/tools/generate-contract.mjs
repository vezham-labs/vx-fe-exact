import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { checkContract } from './contract.mjs'

const [mode, ...other] = process.argv.slice(2)
assert.equal(other.length, 0)
assert([undefined, '--write', '--snapshot'].includes(mode))
const name = 'crm.openapi.v1.json'
const dir = resolve(import.meta.dirname, '../src/generated')
const snapshot = join(dir, name)
const source =
  mode === '--snapshot'
    ? snapshot
    : resolve(
        process.env.CRM_OPENAPI ||
          resolve(
            import.meta.dirname,
            '../../../../../../27-vx-be/apps/todo-api',
            name
          )
      )
const output = join(dir, 'contacts.generated.ts')
const read = path => readFileSync(path, 'utf8')
const doc = JSON.parse(read(source))
checkContract(doc)
const schema = JSON.stringify(doc, null, 2) + '\n'
if (mode !== '--write')
  assert.equal(
    read(snapshot),
    schema,
    'Go CRM schema differs from the reviewed snapshot. Review the changes before regenerating.'
  )

// vx-bot/NOTE: Generate from the validated bytes. Normal frontend QA only uses the snapshot.
const temp = mkdtempSync(join(tmpdir(), 'vx-crm-schema-'))
try {
  const local = join(temp, name)
  const generated = join(temp, 'contacts.ts')
  writeFileSync(local, schema)
  const args = [local, '--immutable', '-o', generated]
  const bin = process.env.CRM_OPENAPI_BIN || process.env.TODO_OPENAPI_BIN
  if (bin) execFileSync(bin, args)
  else
    execFileSync('pnpm', ['dlx', 'openapi-typescript@7.10.1', ...args], {
      stdio: 'inherit'
    })
  const types = read(generated)
  if (mode === '--write') {
    mkdirSync(dir, { recursive: true })
    writeFileSync(snapshot, schema)
    writeFileSync(output, types)
  } else
    assert.equal(
      read(output),
      types,
      'Stale CRM types. Review the schema before running generate-contract.'
    )
  console.log('PASS CRM OpenAPI and TypeScript', mode || 'Go checkout')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
