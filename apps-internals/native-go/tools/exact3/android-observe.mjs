import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'

import {
  bundle,
  interactions,
  packetFor,
  readStatus,
  registered,
  registeredLabels,
  sha,
  updates,
  verifyRow
} from '../../../../vx/tools/native-kit/testing/android-probe.mjs'

const center = node => {
  const result = /^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/.exec(node.bounds)
  assert(result)
  const [, x, y, x2, y2] = result.map(Number)
  assert(x < x2 && y < y2)
  return [String(Math.floor((x + x2) / 2)), String(Math.floor((y + y2) / 2))]
}
const nodeFor = (nodes, ...ids) =>
  nodes.find(n =>
    ids.some(
      key =>
        n.text === key ||
        n['content-desc'] === key ||
        n['resource-id'] === key ||
        n['resource-id']?.endsWith('/' + key)
    )
  )
const component = bundle + '/exact.android.ExactActivity'

// vx-bot/NOTE: The keyboard can temporarily hide the app from UI Automator.
// Repeat only the read. Never type, tap or apply a preview a second time.
export const readAppTree = async (active, dump, parse, pause = wait) => {
  for (let attempt = 1; attempt <= 4; attempt++) {
    active()
    const xml = dump()
    const nodes = parse(xml, bundle)
    if (nodes.length) {
      active()
      return { nodes, hash: sha(xml) }
    }
    if (attempt < 4) await pause(250 * attempt)
  }
  throw new Error('Missing Android accessibility tree after four reads')
}

// vx-bot/NOTE: Use the exact lab activity for every dump. Only generated,
// non-sensitive test packets may go into Android shell arguments.
export const observeAndroid = async ({
  adb,
  own,
  control,
  receipt,
  productTest,
  appNodes
}) => {
  const sh = (...args) => adb('shell', ...args)
  own()
  const launch = sh('am', 'start', '-W', '-n', component)
  assert.match(launch, /^Status: ok$/m)
  const pid = sh('pidof', bundle)
  assert.match(pid, /^[1-9]\d*$/)
  const active = () => {
    own()
    assert.equal(sh('pidof', bundle), pid)
    assert(
      sh('dumpsys', 'activity', 'activities')
        .split('\n')
        .some(
          line =>
            /mResumedActivity|topResumedActivity/.test(line) &&
            line.includes(bundle + '/')
        ),
      'Unexpected Android app in foreground'
    )
  }
  const inspect = (...args) => {
    active()
    const result = sh('dumpsys', 'activity', component, 'vx-preview-3', ...args)
    if (!result.includes('VxPreview='))
      throw new Error(
        'No preview marker from activity: ' + result.slice(0, 108)
      )
    const status = readStatus(result, args[0] === 'register')
    assert.equal(String(status.pid), pid)
    return status
  }
  const ready = async () => {
    for (let n = 0; n < 30; n++) {
      await wait(500)
      const status = inspect()
      if (status.state === 'ready') return status
    }
    throw Error('Android preview never reached a rendered frame')
  }
  const read = () =>
    readAppTree(
      active,
      () => adb('exec-out', 'uiautomator', 'dump', '/dev/tty'),
      appNodes
    )
  const tap = async (scr, ...ids) => {
    const node = nodeFor(scr.nodes, ...ids)
    assert(node && node.enabled === 'true', 'Missing enabled ' + ids.join('/'))
    active()
    sh('input', 'tap', ...center(node))
    await wait(420)
  }
  const see = (screen, ...labels) => {
    for (const label of labels) {
      const node = nodeFor(screen.nodes, label)
      assert(
        node,
        'Missing ' +
          label +
          ' in ' +
          JSON.stringify(
            screen.nodes.map(x => x.text || x['content-desc']).filter(Boolean)
          ).slice(0, 350)
      )
      center(node)
    }
    return labels
  }
  let previous,
    digest = '',
    last
  for (let i = 0; i <= updates.length; i++) {
    const status = await ready()
    if (i === 0 && registered) {
      assert.deepEqual(
        inspect(
          'register',
          status.session,
          ['todos', 'notes', registered].join(',')
        ),
        { ...status, state: 'registered' }
      )
    }
    assert.equal(status.generation, i)
    assert.equal(status.digest, digest)
    if (previous) assert.equal(status.session, previous.session)
    if (productTest) {
      assert(i === 0 && registered)
      return productTest({
        initial: status,
        read,
        tap,
        active,
        sh,
        nodeFor,
        see,
        adb,
        apply: async ({ digest, payload, packet }) => {
          assert.deepEqual(inspect(digest, payload), {
            ...status,
            generation: packet.generation,
            state: 'loading',
            project: packet.project,
            digest
          })
          return ready()
        }
      })
    }
    const notes = status.project === 'notes'
    const start = await read()
    for (const old of [
      'Desk',
      'Team Desk',
      'Note One',
      notes ? 'My tasks' : 'Vezham Notes'
    ])
      assert(!nodeFor(start.nodes, old), 'Stale ' + old)
    const labels = [
      status.project === registered
        ? see(start, ...registeredLabels)
        : notes
          ? see(start, 'Vezham Notes', '0 notes')
          : see(
              start,
              i === 2 || i === 3 ? 'Review tasks' : 'My tasks',
              '0 items left'
            )
    ]
    const screens = [start.hash],
      rejected = []
    if (i > 0 && i < 5) {
      if (notes) await tap(start, 'new', 'New note')
      const form = notes ? await read() : start
      if (notes) await tap(form, 'title', 'Title')
      else await tap(form, 'new-todo', 'New todo', 'What needs doing?')
      const field = (await read()).nodes.find(
        n => n.class === 'android.widget.EditText' && n.focused === 'true'
      )
      assert(field, 'Expected an active editor')
      active()
      sh('input', 'text', notes ? 'Note%sOne' : 'Desk')
      const typed = await read()
      see(typed, notes ? 'Note One' : 'Desk')
      await tap(typed, ...(notes ? ['save', 'Save'] : ['add', 'Add']))
      if (i === 1) {
        const deny = (name, patch, checksum) => {
          const body = Buffer.from(JSON.stringify({ ...last.packet, ...patch }))
          const result = inspect(checksum || sha(body), body.toString('base64'))
          assert.deepEqual(result, { ...status, state: 'rejected' })
          rejected.push(name)
        }
        for (const [name, value] of Object.entries({
          protocol: { version: 2 },
          engine: { engine: 'old' },
          target: { target: 'aarch64-apple-darwin' },
          project: { project: 'inventory' },
          session: { session: 'expired' },
          generation: { generation: 3 }
        }))
          deny(name, { generation: 2, ...value })
        deny('checksum', { generation: 2 }, '0'.repeat(64))
        deny('replay', {})
      }
      const end = await read()
      labels.push(
        notes
          ? see(end, 'Note One', '1 note')
          : see(end, i === 3 ? 'Team Desk' : 'Desk', '1 item left')
      )
      screens.push(end.hash)
    }
    const row = { status, labels, screens, rejected }
    verifyRow(row, i, previous, digest)
    console.log(
      'Verified preview',
      pid,
      i,
      labels.flat().join(', '),
      rejected.length,
      'refusals'
    )
    if (i === updates.length) {
      assert.deepEqual(inspect(), status)
      return row
    }
    const answer = await control('/advance', { receipt, row })
    assert.equal(answer.complete, false)
    last = packetFor(answer.data, status)
    digest = last.digest
    assert.equal(answer.digest, digest)
    const accepted = inspect(digest, last.payload)
    assert.deepEqual(accepted, {
      ...status,
      generation: i + 1,
      state: 'loading',
      project: last.packet.project,
      digest
    })
    previous = status
  }
}

// vx-bot/NOTE: Keep the final observation on the mini until the owned
// process has exited and ADB no longer lists its serial, even as offline.
export const finishAndroid = async ({
  row,
  receipt,
  control,
  alive,
  serial,
  devices,
  pause = wait
}) => {
  assert.equal(row.status.generation, updates.length)
  assert(!alive(), 'Check the dedicated emulator')
  for (let attempt = 0; attempt < 20; attempt++) {
    const [header, ...lines] = devices().trim().split(/\r?\n/)
    assert.equal(
      header.trim(),
      'List of devices attached',
      'Unexpected ADB listing'
    )
    if (!lines.some(line => line.trim().split(/\s+/)[0] === serial)) {
      if (interactions) {
        assert.equal(row.status.project, 'notes')
        return
      }
      const answer = await control('/advance', { receipt, row, shutdown: true })
      assert.deepEqual(answer, { complete: true })
      return
    }
    if (attempt < 19) await pause(500)
  }
  throw Error('Dedicated emulator still listed in ADB')
}
