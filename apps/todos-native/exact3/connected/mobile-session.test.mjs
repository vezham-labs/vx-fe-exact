import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import {
  emptySnapshot,
  newDraft,
  saveDraft
} from '../../../../packages/vx/products/todos/src/connected.ts'
import { readDatabase, writeDatabase } from './migrate.mjs'
import { mobileOptions, rehearse } from './mobile-session.mjs'

test('only the Android session pins the loopback port to the emulator Host', () => {
  assert.deepEqual(mobileOptions([]), { brokerPort: 0 })
  assert.deepEqual(mobileOptions(['--android']), { brokerPort: 48786 })
  for (const args of [['--port', '1234'], ['--android', '1234'], ['android']])
    assert.throws(
      () => mobileOptions(args),
      /Expected no arguments or --android/
    )
})

const scenario = (t, steps) => {
  const exchange = mkdtempSync(join(tmpdir(), 'vx-stopped-todos-'))
  t.after(() => rmSync(exchange, { recursive: true, force: true }))
  const file = name => join(exchange, name + '.sqlite')
  const messages = []
  const accounts = {
    operations: [],
    offlineWrites: 0,
    lostReplies: 0,
    online: value => assert.equal(value, true),
    dropNext: () => assert.equal(messages.length, 1)
  }
  const network = {}
  const lines = steps({ file, accounts, network, messages })
  return {
    messages,
    file,
    run: () =>
      rehearse({ accounts, network, port: '50123' }, exchange, lines, event =>
        messages.push(event)
      )
  }
}
test('EOF and out-of-order commands stop before any queue is accepted', async t => {
  for (const commands of [[], ['quit'], ['peers']]) {
    const { run, messages, file } = scenario(t, () => commands.values())
    await assert.rejects(run(), /Session cancelled|Unexpected checkpoint/)
    assert.deepEqual(
      messages.map(m => m.next),
      ['queued']
    )
    assert.deepEqual(readDatabase(file('seed')), { version: 2, entries: [] })
    assert(!existsSync(file('queued-v1')))
  }
})

test('a copied file without the offline attempt cannot certify delivery', async t => {
  const { run } = scenario(t, function* ({ network }) {
    network.afterProof = undefined
    yield 'queued'
  })
  await assert.rejects(run(), /Expected an offline sync attempt/)
})

test('a missing acknowledgement must correspond to the original stored operation', async t => {
  for (const failure of ['missing loss', 'other edit']) {
    const { run, messages, file } = scenario(
      t,
      function* ({ file, accounts, network, messages }) {
        const scope = { accountId: 'alice', workspaceId: 'north' }
        const draft = {
          ...newDraft(scope, randomUUID(), new Date().toISOString()),
          title: messages[0].title
        }
        const id = randomUUID()
        const entry = op => ({
          id: '["alice","north"]',
          body: JSON.stringify(saveDraft(emptySnapshot(scope), draft, op).state)
        })
        writeDatabase(file('queued'), [entry(id)])
        network.afterProof = undefined
        accounts.offlineWrites++
        yield 'queued'
        accounts.operations.push(id)
        if (failure === 'other edit') accounts.lostReplies++
        writeDatabase(file('lost'), [
          entry(failure === 'other edit' ? randomUUID() : id)
        ])
        yield 'lost'
      }
    )
    await assert.rejects(
      run(),
      failure === 'other edit'
        ? /deep-equal/
        : /Expected a lost acknowledgement/
    )
    assert.deepEqual(
      messages.map(m => m.next),
      ['queued', 'lost']
    )
    assert(!existsSync(file('restored')))
  }
})
