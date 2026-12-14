import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { lstatSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const stageTicket = (container, invite, expected) => {
  assert.equal(invite.project, expected)
  assert.match(expected, /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
  assert(
    Number.isInteger(invite.port) && invite.port > 1023 && invite.port < 65536
  )
  assert.match(invite.id, /^[a-f0-9]{32}$/)
  const prefix = [expected, invite.port, invite.id, ''].join('.')
  assert(
    typeof invite.code === 'string' &&
      invite.code.startsWith(prefix) &&
      /^[0-9a-f]{64}$/.test(invite.code.slice(prefix.length)),
    'Bad single-use code'
  )
  assert.equal(
    invite.invitation,
    'vxnativego://pair/' +
      expected +
      '?port=' +
      invite.port +
      '&id=' +
      invite.id
  )
  assert(invite.expires > Date.now(), 'Expired preview request')
  const directory = join(realpathSync(container), 'tmp')
  assert(
    lstatSync(directory).isDirectory() && realpathSync(directory) === directory
  )
  const id = randomUUID(),
    file = join(directory, 'vx-go-' + id)
  writeFileSync(file, invite.code, { flag: 'wx', mode: 0o600 })
  return { id, clear: () => rmSync(file, { force: true }) }
}
