import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const input = resolve(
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
assert.equal(doc.openapi, '3.1.0')
const route = (method, operation) => {
  const matches = Object.entries(doc.paths).filter(
    ([, entry]) => entry[method]?.operationId === operation
  )
  assert.equal(matches.length, 1)
  assert.match(matches[0][0], /^\/api\/v1\/workspaces\/\{workspace\}\/[a-z-]+$/)
  return JSON.stringify(matches[0][0])
}
const temp = mkdtempSync(join(tmpdir(), 'vx-api-types-'))
try {
  const target = join(temp, 'types.ts')
  const args = [input, '--immutable', '-o', target]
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
    if (!/^[a-z][a-z0-9-]{0,62}$/.test(workspace)) throw new Error('Invalid workspace')
    return Object.freeze({
        accountId,
        workspaceId: workspace,
        applyMutation: (body: RequestBody) => send(${route('post', 'applyMutation')}.replace('{workspace}', workspace), body),
        listChanges: (after: number) => {
            if (!Number.isSafeInteger(after) || after < 0) throw new Error('Invalid cursor')
            return send(${route('get', 'listChanges')}.replace('{workspace}', workspace) + '?after=' + after)
        }
    })
}
`
  if (process.argv.includes('--write')) writeFileSync(output, source)
  else
    assert(
      readFileSync(output, 'utf8') === source,
      'Stale v1 workspace client. Run generate-workspace.'
    )
} finally {
  rmSync(temp, { recursive: true, force: true })
}
