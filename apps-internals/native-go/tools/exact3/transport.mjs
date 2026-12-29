import assert from 'node:assert/strict'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { listenExact3, previewClient, sign } from '../pairing.mjs'

export const digest = data => createHash('sha256').update(data).digest('hex')

// vx-bot/NOTE: Pair after the build finishes so a cold toolchain cannot exhaust
// the invitation lifetime. Neither the invitation nor the session key leaves this process.
export const paired = async (
  project,
  artifact,
  apply,
  client = previewClient,
  catalog
) => {
  let invitation
  const service = await listenExact3({
    client,
    catalog,
    project,
    onInvite: value => {
      invitation = value
    }
  })
  try {
    const { port, id, code } = invitation
    let key = code.split('.').at(-1),
      counter = 0
    const send = async (op, since = 0) => {
      const nonce = randomBytes(16).toString('hex')
      const seq = ++counter
      const res = await fetch('http://127.0.0.1:' + port + '/' + op, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: {
          'vx-counter': String(seq),
          'vx-revision': String(since),
          'vx-client': Buffer.from(JSON.stringify(client)).toString('base64'),
          'vx-request': nonce,
          'vx-proof': sign(key, [id, project, op, seq, since, nonce].join('/'))
        }
      })
      assert.equal(res.status, 200, 'Preview worker rejected ' + op)
      const body = await res.text()
      const signature = res.headers.get('vx-signature')
      assert.match(signature, /^[a-f0-9]{64}$/)
      assert(
        timingSafeEqual(
          Buffer.from(signature),
          Buffer.from(sign(key, nonce + '/' + body))
        )
      )
      const data = JSON.parse(body)
      assert.equal(data.project, project)
      return data
    }
    service.publish(artifact)
    key = (await send('pair')).sessionKey
    assert.match(key, /^[a-f0-9]{64}$/)
    const { revision, generation, failure } = await send('poll')
    assert.equal(revision, 1)
    assert.equal(failure, false)
    assert.deepEqual(generation, artifact)
    const receipt = await apply(generation)
    assert.equal((await send('poll', revision)).generation, null)
    await send('close', revision)
    return receipt
  } finally {
    await service.close()
  }
}

export const present = async (
  folder,
  send,
  packet,
  project = packet.project,
  expected
) => {
  const body = JSON.stringify(packet)
  const hash = digest(body)
  const path = join(folder, 'control.preview')
  writeFileSync(path, body, { flag: 'wx', mode: 0o600 })
  try {
    const receipt = await send('vx-preview', {
      project,
      digest: expected ?? hash
    })
    assert.equal(receipt.digest, hash)
    assert.equal(receipt.project, project)
    assert.equal(receipt.generation, packet.generation)
    assert.equal(receipt.retired, true)
    return receipt
  } finally {
    unlinkSync(path)
  }
}
