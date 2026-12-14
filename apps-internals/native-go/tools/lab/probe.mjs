import assert from 'node:assert/strict'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'

export const probe = async ({
  stream,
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
  if (!verify) {
    const until = Date.now() + 115000
    for (;;) {
      check()
      const { paired, confirmed } = await control('/status')
      if (paired && confirmed > 0) break
      assert(Date.now() < until, 'Pairing timed out')
      await delay(500)
    }
    stream.setTimeout(0)
    console.log('Connected. Save changes in Todos. Press Control-C to stop.')
    await new Promise(resolve => {
      const timer = setTimeout(resolve, 3300000)
      process.once('SIGINT', () => {
        clearTimeout(timer)
        resolve()
      })
    })
    return
  }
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
