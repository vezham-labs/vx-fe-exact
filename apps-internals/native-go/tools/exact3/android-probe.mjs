import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export const bundle = 'app.vezham.native.go.exact3'
export const exact = 'c4ad19469dad4a860ec2389223e894a86c683187'
export const target = 'aarch64-linux-android'
export const sha = bytes => createHash('sha256').update(bytes).digest('hex')
export const updates = ['todos', 'contract', 'logic', 'notes', 'todos', 'notes']
const fingerprint = /^[a-f0-9]{64}$/
const projectAt = n =>
  n === 0 || updates[n - 1] === 'notes' ? 'notes' : 'todos'

export const verifyAndroidKit = (dir, receipt) => {
  assert.match(receipt, fingerprint)
  assert.deepEqual(readdirSync(dir).sort(), ['build.json', 'native-go.apk'])
  const read = name => {
    const path = join(dir, name)
    assert(lstatSync(path).isFile())
    return readFileSync(path)
  }
  const bytes = read('build.json')
  assert.equal(sha(bytes), receipt)
  const { commit, runId, attempt, sha256, ...meta } = JSON.parse(bytes)
  assert.deepEqual(meta, { format: 1, bundle, engine: exact, target })
  assert.match(commit, /^[0-9a-f]{40}$/)
  for (const id of [runId, attempt]) assert.match(id, /^[1-9][0-9]*$/)
  assert.equal(sha(read('native-go.apk')), sha256)
  return { receipt, commit, runId, attempt, sha256 }
}

export const readStatus = text => {
  const hits = [...text.matchAll(/^\s*VxPreview=(\{[^\n]+\})\s*$/gm)]
  assert.equal(hits.length, 1, 'Expected one Exact 3 preview activity')
  const status = JSON.parse(hits[0][1])
  const { pid, version, session, state, project, generation, digest } = status
  assert.equal(version, 3)
  assert(Number.isSafeInteger(pid) && pid > 0)
  assert.match(session, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/)
  assert(
    Number.isSafeInteger(generation) &&
      generation >= 0 &&
      generation <= updates.length
  )
  assert.equal(project, projectAt(generation))
  if (generation) assert.match(digest, fingerprint)
  else assert.equal(digest, '')
  assert(['ready', 'loading', 'rejected'].includes(state))
  return status
}

export const packetFor = (data, previous, platform = target) => {
  assert([target, 'aarch64-apple-ios-sim'].includes(platform))
  const generation = previous.generation + 1
  assert(generation <= updates.length)
  assert.equal(previous.state, 'ready')
  assert.equal(data.project, projectAt(generation))
  assert.equal(data.version, 3)
  assert.equal(data.engine, exact)
  assert.equal(data.target, platform)
  for (const [key, prefix] of [
    ['plan', 'EXPL'],
    ['ibc', 'IBC0']
  ]) {
    const bytes = Buffer.from(data[key], 'base64')
    assert.equal(bytes.toString('base64'), data[key])
    assert(bytes.length >= 32 && bytes.length <= 32768)
    assert.equal(bytes.toString('ascii', 0, 4), prefix)
  }
  const ios = platform === 'aarch64-apple-ios-sim'
  if (ios) {
    const table = Buffer.from(data.sites, 'base64')
    assert.equal(data.sites, table.toString('base64'))
    assert(table.length > 68 && table.length <= 32768)
    assert.equal(table.readUInt32BE(0), 0x58535401)
    assert.equal(
      table.subarray(4, 36).toString('hex'),
      sha(Buffer.from(data.plan, 'base64'))
    )
    assert.equal(
      table.subarray(-32).toString('hex'),
      sha(table.subarray(0, -32))
    )
  }
  const packet = { ...data, session: previous.session, generation }
  assert.equal(Object.keys(packet).length, ios ? 9 : 8)
  const body = Buffer.from(JSON.stringify(packet))
  assert(body.length <= 49152)
  return { digest: sha(body), payload: body.toString('base64'), packet }
}

export const verifyRow = (row, index, prior, digest) => {
  const { status, screens, labels, rejected } = row
  assert.equal(status.state, 'ready')
  assert.equal(status.generation, index)
  assert.equal(status.digest, digest)
  assert.equal(status.project, projectAt(index))
  readStatus('VxPreview=' + JSON.stringify(status))
  if (prior) {
    assert.equal(status.pid, prior.pid)
    assert.equal(status.session, prior.session)
  }
  const notes = status.project === 'notes'
  const adding = index > 0 && index < 5
  const label = index === 2 || index === 3 ? 'Review tasks' : 'My tasks'
  const title = index === 3 ? 'Team Desk' : 'Desk'
  const start = notes ? ['Vezham Notes', '0 notes'] : [label, '0 items left']
  const end = notes ? ['Note One', '1 note'] : [title, '1 item left']
  assert.deepEqual(labels, adding ? [start, end] : [start])
  assert.equal(screens.length, labels.length)
  for (const hash of screens) assert.match(hash, fingerprint)
  assert.equal(new Set(screens).size, screens.length)
  assert.deepEqual(
    rejected,
    index === 1
      ? [
          'protocol',
          'engine',
          'target',
          'project',
          'session',
          'generation',
          'checksum',
          'replay'
        ]
      : []
  )
  return status
}
