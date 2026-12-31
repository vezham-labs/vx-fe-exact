import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  exact,
  registered,
  updates
} from '../../../../vx/tools/native-kit/testing/android-probe.mjs'
import {
  iosTarget,
  requestFor
} from '../../../../vx/tools/native-kit/testing/ios-probe.mjs'
import { iosClient } from '../pairing.mjs'
import { pairedPacket } from './android-link.mjs'

// vx-bot/NOTE: Compile the same Swift decoder on the Mac. The harness receives
// the fresh test key and bounded fixture bytes only through standard input.
export const checkWire = async base => {
  const key = randomBytes(32),
    session = randomUUID()
  const source = readFileSync(
    join(import.meta.dirname, 'IosPreview.swift'),
    'utf8'
  )
  const start = source.indexOf('  struct VxRequest: Decodable {')
  const end = source.indexOf('  @MainActor', start)
  assert(start > 0 && end > start)
  const harness = readFileSync(
    join(import.meta.dirname, 'IosWire.swift.template'),
    'utf8'
  )
  const file = join(base, 'Wire.swift')
  writeFileSync(
    file,
    'import Foundation\nimport CryptoKit\n' +
      source.slice(start, end) +
      harness,
    { flag: 'wx' }
  )
  const rows = []
  const status = { state: 'ready', generation: 0, session }
  for (const name of updates) {
    const bytes = file =>
      readFileSync(join(base, name + '-assets', file), 'base64')
    const { packet, digest } = await pairedPacket(
      {
        version: 3,
        engine: exact,
        target: iosTarget,
        project:
          name === 'registered'
            ? registered
            : name === 'notes'
              ? 'notes'
              : 'todos',
        plan: bytes('app.plan'),
        ibc: bytes('app.ibc'),
        sites: bytes('app.sites')
      },
      status,
      iosClient,
      name
    )
    const add = (ok, patch = {}, auth = key, sum) => {
      const request = requestFor(
        auth,
        Buffer.from(JSON.stringify({ ...packet, ...patch })),
        sum
      )
      if (ok && !patch.project) assert.equal(request.digest, digest)
      rows.push({ ok, request, generation: status.generation })
    }
    add(true)
    add(true, { project: 'project-49' })
    add(false, {
      project: registered === 'project-50' ? 'project-51' : 'project-50'
    })
    add(false, {}, randomBytes(32))
    add(false, {}, key, '0'.repeat(64))
    for (const change of [
      { generation: status.generation },
      { generation: status.generation + 2 },
      { target: 'aarch64-linux-android' },
      { extra: true },
      { version: 2 },
      { session: randomUUID() },
      { project: 'inventory' },
      { engine: 'wrong' },
      { plan: packet.ibc },
      { ibc: packet.plan },
      { sites: undefined },
      { sites: bytes('app.plan') },
      {
        sites: readFileSync(
          join(
            base,
            (name === 'notes' ? 'todos' : 'notes') + '-assets',
            'app.sites'
          ),
          'base64'
        )
      },
      {
        sites: Buffer.concat([
          Buffer.from(packet.sites, 'base64').subarray(0, -32),
          Buffer.alloc(32)
        ]).toString('base64')
      }
    ])
      add(false, change)
    status.generation++
  }
  const result = execFileSync('/usr/bin/xcrun', ['swift', file], {
    encoding: 'utf8',
    input: JSON.stringify({
      secret: key.toString('base64'),
      session,
      registered,
      rows
    }),
    timeout: 90000
  }).trim()
  assert.equal(
    result,
    registered
      ? 'PASS Swift verification with 14 actual payloads and 119 refusals'
      : 'PASS Swift verification with 12 actual payloads and 102 refusals'
  )
  console.log(result)
}
