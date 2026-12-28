import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { workspaceContract, workspaceId } from './workspace-contract.mjs'

const snapshot = resolve(
  import.meta.dirname,
  '../src/generated/openapi.v1.json'
)
const mode = process.argv[2]
assert(
  process.argv.length <= 3 &&
    [undefined, '--write', '--snapshot'].includes(mode),
  'Use --snapshot, --write or no flags'
)
const input =
  mode === '--snapshot'
    ? snapshot
    : resolve(
        process.env.TODO_OPENAPI ||
          resolve(
            import.meta.dirname,
            '../../../../../../27-vx-be/apps/todo-api/openapi.v1.json'
          )
      )
const output = resolve(
  import.meta.dirname,
  '../src/generated/workspace.generated.ts'
)
const doc = JSON.parse(readFileSync(input, 'utf8'))
const routes = workspaceContract(doc)
if (mode === undefined)
  assert.deepEqual(
    doc,
    JSON.parse(readFileSync(snapshot, 'utf8')),
    'Go OpenAPI differs from the reviewed frontend snapshot. Review before running generate-workspace.'
  )
const temp = mkdtempSync(join(tmpdir(), 'vx-api-types-'))
try {
  const target = join(temp, 'types.ts')
  // vx-bot/NOTE: Generate from the same bytes reviewed by this invocation, even if the sibling checkout changes during generation.
  const local = join(temp, 'openapi.v1.json')
  const schema = JSON.stringify(doc, null, 2) + '\n'
  writeFileSync(local, schema)
  const args = [local, '--immutable', '-o', target]
  const bin = process.env.TODO_OPENAPI_BIN
  if (bin) execFileSync(bin, args)
  else
    execFileSync('pnpm', ['dlx', 'openapi-typescript@7.10.1', ...args], {
      stdio: 'inherit'
    })
  const source =
    readFileSync(target, 'utf8') +
    `
type RequestBody = operations['applyMutation']['requestBody']['content']['application/json']
type Send<T> = (path: string, body?: RequestBody) => Promise<T>
type Transport<T> = Readonly<{ accountId: string; send: Send<T> }>
export const todoWorkspaceClient = <T>(workspace: string, { accountId, send }: Transport<T>) => {
    if (typeof accountId !== 'string' || !accountId.trim()) throw new Error('Missing account')
    if (!${workspaceId}.test(workspace)) throw new Error('Invalid workspace')
    return Object.freeze({
        accountId,
        workspaceId: workspace,
        applyMutation: (body: RequestBody) => send(${JSON.stringify(routes.mutations)}.replace('{workspace}', workspace), body),
        listChanges: (after: number) => {
            if (!Number.isSafeInteger(after) || after < 0) throw new Error('Invalid cursor')
            return send(${JSON.stringify(routes.changes)}.replace('{workspace}', workspace) + '?after=' + after)
        }
    })
}
`
  if (mode === '--write') {
    writeFileSync(snapshot, schema)
    writeFileSync(output, source)
  } else
    assert(
      readFileSync(output, 'utf8') === source,
      'Stale v1 workspace client. Run generate-workspace.'
    )
} finally {
  rmSync(temp, { recursive: true, force: true })
}
