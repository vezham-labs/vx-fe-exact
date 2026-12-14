import assert from 'node:assert/strict'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'

export const probe = async ({
  stream,
  build,
  signal,
  linked,
  control,
  pid,
  android,
  check,
  verify
}) => {
  stream.setTimeout(180000, () =>
    stream.destroy(new Error('Native Go agent timed out'))
  )
  const lines = createInterface({ input: stream })[Symbol.asyncIterator]()
  const read = async () => {
    signal?.throwIfAborted()
    const { done, value } = await lines.next()
    assert(!done, 'Agent disconnected')
    const reply = JSON.parse(value)
    assert(!reply.error && !reply.pushed, reply.error || 'Preview lost focus')
    return reply
  }
  const ready = await read()
  assert(ready.ready)
  if (!android) assert.equal(ready.pid, pid)
  const ask = async op => {
    stream.write(JSON.stringify(op) + '\n')
    return read()
  }
  const state = async () => {
    const clock = await ask({ op: 'clock', data: true })
    assert(clock.settled)
    return (await ask({ op: 'state' })).resources.listData
  }
  const node = async testId =>
    (await ask({ op: 'tree' })).nodes.find(
      n => !n.inactive && n.props.testId === testId
    )
  await linked()
  const counts = []
  const wait = async (revision, text) => {
    const end = Date.now() + (revision === 1 ? 115000 : 30000)
    let seen
    while (Date.now() < end) {
      check()
      const { confirmed, paired } = await control('/status')
      if (paired && confirmed === revision) {
        const data = await state()
        seen = (await node('count'))?.props.text
        if (seen === text) {
          assert.equal(data.remaining, parseInt(text, 10))
          counts.push(seen)
          console.log('Live', revision, seen)
          return data
        }
      }
      await delay(300)
    }
    throw new Error(
      'Missing live revision ' +
        revision +
        ' last label ' +
        (seen ?? 'unavailable')
    )
  }
  if (!verify) return monitor({ build, signal, check, stream, control })
  const baseline = await wait(1, '0 items left')
  assert.deepEqual(baseline.items, [])
  const id = (await node('new-todo')).id
  const title = 'Retain on save'
  await ask({ op: 'type', id, text: title })
  await ask({ op: 'type', id, key: 'Enter' })
  assert.equal((await state()).items[0].title, title)
  await ask({ op: 'tap', id: (await node('toggle-1')).id })
  const done = await state()
  assert.equal(done.items[0].done, true)
  await control('/advance', { next: 1 })
  assert.deepEqual(await wait(2, '0 items pending'), done)
  assert.equal((await node('title-1')).props.text, title)
  await ask({ op: 'tap', id: (await node('remove-1')).id })
  assert.deepEqual((await state()).items, [])
  await control('/advance', { next: 2 })
  assert.deepEqual((await wait(3, '7 items pending')).items, [])
  await control('/advance', { next: 3 })
  assert.deepEqual(await wait(4, '0 items left'), baseline)
  check()
  return { pid, counts, retained: true }
}

export const monitor = async ({
  build,
  signal,
  check,
  stream,
  control,
  command
}) => {
  const until = Date.now() + 115000
  for (;;) {
    signal?.throwIfAborted()
    check()
    const { paired, confirmed } = await control('/status')
    if (paired && confirmed > 0) break
    assert(Date.now() < until, 'Pairing timed out')
    await delay(500)
  }
  stream?.setTimeout(0)
  console.log(
    'Connected.',
    build.project ?? 'todos',
    'Press Control-C to stop.'
  )
  let ended = signal?.aborted ?? false,
    misses = 0
  const stop = () => {
    ended = true
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.once(signal, stop)
  try {
    const expires = Date.now() + 3300000
    while (!ended && Date.now() < expires && !stream?.destroyed) {
      await delay(1000)
      if (signal?.aborted || ended) break
      try {
        const status = await control('/status')
        // vx-bot/NOTE: The Apple session can return Home and use offline examples while its agent stays connected.
        if (status.id !== build.id || (!stream && !status.paired)) break
        if ((await command?.()) === 'quit') break
        check()
        misses = 0
      } catch (error) {
        if (
          ![
            'ECONNRESET',
            'ETIMEDOUT',
            'EHOSTUNREACH',
            'ECONNREFUSED',
            'ENETUNREACH'
          ].includes(error.code)
        )
          throw error
        if (++misses >= 5) break
      }
    }
  } finally {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
      process.off(signal, stop)
  }
  return
}
