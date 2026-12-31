import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

export const freePort = async () => {
  const socket = createServer()
  socket.listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  const closed = once(socket, 'close')
  socket.close()
  await closed
  return port
}
export const startAPI = async (
  folder,
  port,
  policy,
  web = false,
  { binary = process.env.TODO_API_BIN, probe = 'crm/contacts/1' } = {}
) => {
  assert(binary, 'Set TODO_API_BIN to the local Go binary')
  const child = spawn(binary, [], {
    cwd: folder,
    env: {
      TODO_DB: join(folder, 'crm.sqlite'),
      TODO_PORT: String(port),
      [web ? 'TODO_OIDC_CONFIG' : 'TODO_ACCESS_FILE']: policy
    },
    stdio: ['ignore', 'pipe', 'inherit']
  })
  const closed = once(child, 'close')
  const stop = async () => {
    if (child.exitCode === null) child.kill('SIGTERM')
    await closed
  }
  try {
    const result = await Promise.race([
      once(child.stdout, 'data'),
      closed.then(() => {
        throw Error('API failed to start')
      })
    ])
    assert.equal(String(result[0]).trim(), 'Todo API: 127.0.0.1:' + port)
    for (let i = 0; i < 50; i++) {
      try {
        const res = await fetch(
          'http://127.0.0.1:' + port + '/api/v1/workspaces/north/' + probe,
          {
            headers: { connection: 'close' },
            redirect: 'error',
            signal: AbortSignal.timeout(1000)
          }
        )
        await res.arrayBuffer()
        assert.equal(res.status, web ? 403 : 401)
        return stop
      } catch (e) {
        if (e.cause?.code !== 'ECONNREFUSED') throw e
      }
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    throw Error('API is not ready')
  } catch (e) {
    await stop()
    throw e
  }
}
const atomic = (path, data) => {
  writeFileSync(path + '.new', JSON.stringify(data), {
    flag: 'wx',
    mode: 0o600
  })
  renameSync(path + '.new', path)
}
export const startLab = async (folder, port = 0) => {
  port = port || (await freePort())
  const policy = join(folder, 'access.json')
  const expires = Date.now() + 840000
  const tokens = {
    alice: randomBytes(32).toString('hex'),
    bob: randomBytes(32).toString('hex')
  }
  const rights = (role = 'editor') =>
    atomic(
      policy,
      Object.entries(tokens).map(([account, token]) => ({
        account,
        expires_at_ms: expires,
        sha256: createHash('sha256').update(token).digest('hex'),
        workspaces: { north: 'editor', south: 'editor' },
        crm_workspaces: {
          south: 'reader',
          ...(role || account === 'bob'
            ? { north: account === 'bob' ? 'editor' : role }
            : {})
        }
      }))
    )
  rights()
  const stop = await startAPI(folder, port, policy)
  const homes = new Set()
  return {
    port,
    rights,
    lease: (dir, workspace = 'north', account = 'alice') => {
      assert(Object.hasOwn(tokens, account))
      mkdirSync(dir, { recursive: true, mode: 0o700 })
      atomic(join(dir, 'lease.json'), {
        epoch: randomUUID(),
        account,
        workspace,
        contact: 1,
        port,
        expires,
        token: tokens[account]
      })
      homes.add(dir)
    },
    async note(account, edit) {
      const response = await fetch(
        'http://127.0.0.1:' + port + '/api/v1/workspaces/north/crm/contacts/1',
        {
          headers: {
            // vx-bot/NOTE: XCTest can block this process beyond the Go idle timeout between calls.
            connection: 'close',
            authorization: 'Bearer ' + tokens[account],
            'Content-Type': 'application/json'
          },
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
          method: edit ? 'POST' : 'GET',
          body: edit ? JSON.stringify(edit) : undefined
        }
      )
      if (response.status !== 200)
        throw new Error('Unexpected CRM API status ' + response.status)
      return response.json()
    },
    async stop() {
      await stop()
      rmSync(policy, { force: true })
      for (const dir of homes) rmSync(join(dir, 'lease.json'), { force: true })
    }
  }
}
