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
  withFolds,
  withLargeText,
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
  const settle = async () => {
    const clock = await ask({ op: 'clock', data: true })
    assert(clock.settled)
  }
  const state = async () => {
    await settle()
    return (await ask({ op: 'state' })).resources.listData
  }
  const node = async testId =>
    (await ask({ op: 'tree' })).nodes.find(
      n => !n.inactive && n.props.testId === testId
    )
  await linked()
  if (!verify) return monitor({ build, signal, check, stream, control })
  if (build.project === 'reminders' || build.project === 'notes') {
    const run = build.project === 'notes' ? checkNotes : checkReminders
    const result = await run({
      node,
      ask,
      settle,
      control,
      check,
      withFolds,
      withLargeText,
      android
    })
    return { ...result, pid, project: build.project }
  }
  if (build.project === 'field-notes') {
    const result = await checkCounter({ node, ask, settle, check, control })
    return { ...result, pid, project: build.project }
  }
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
  const editor = await checkEditor({
    node,
    ask,
    settle,
    state,
    done,
    android,
    withFolds,
    withLargeText
  })
  await ask({ op: 'tap', id: (await node('remove-1')).id })
  assert.deepEqual((await state()).items, [])
  await control('/advance', { next: 2 })
  assert.deepEqual((await wait(3, '7 items pending')).items, [])
  await control('/advance', { next: 3 })
  assert.deepEqual(await wait(4, '0 items left'), baseline)
  check()
  return { pid, counts, retained: true, editor }
}

// vx-bot/NOTE: The Contract revision retains the live counter. A new data module starts fresh.
export const checkCounter = async ({ node, ask, settle, check, control }) => {
  const counts = [],
    taps = []
  const value = async () => {
    await settle()
    return (await node('value'))?.props.text
  }
  const tap = async expected => {
    const button = await node('add')
    assert(button, 'Missing generated Add button')
    await ask({ op: 'tap', id: button.id })
    const text = await value()
    assert.equal(text, expected)
    taps.push(text)
  }
  const wait = async (revision, expected) => {
    const end = Date.now() + (revision === 1 ? 115000 : 30000)
    let seen
    while (Date.now() < end) {
      check()
      const { paired, confirmed } = await control('/status')
      if (paired && confirmed === revision) {
        seen = await value()
        if (seen === expected) return
      }
      await delay(250)
    }
    throw new Error(
      'Missing counter revision ' +
        revision +
        ' expected ' +
        expected +
        ' saw ' +
        seen
    )
  }
  const advance = next => control('/advance', { next })
  await wait(1, '0')
  counts.push('0')
  await tap('1')
  await tap('2')
  await advance(1)
  await wait(2, 'Edited 2')
  counts.push('Edited 2')
  await advance(2)
  await wait(3, 'Edited 0')
  await tap('Edited 7')
  counts.push(taps.at(-1))
  await advance(3)
  await wait(4, '0')
  counts.push('0')
  await tap('1')
  check()
  return { counts, taps, retained: true }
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

const checkEditor = async ({
  node,
  ask,
  settle,
  state,
  done,
  android,
  withFolds,
  withLargeText
}) => {
  const active = async testId => {
    const item = await node(testId)
    assert(item, 'Missing active ' + testId)
    return item
  }
  const tap = async testId => {
    const id = (await active(testId)).id
    const reply = await ask({ op: 'tap', id })
    if (!android && (testId === 'save-edit' || testId === 'cancel-edit')) {
      assert.equal(reply.tapped, id)
      assert.equal(reply.delivery, 'host-activation')
      assert.equal(reply.native, 'confirmation')
    }
    await ask({ op: 'clock', settle: true })
  }
  const type = async (testId, data) =>
    ask({ op: 'type', id: (await active(testId)).id, ...data })
  const draft = 'Review after resizing'
  await type('new-todo', { text: 'Keep active' })
  await type('new-todo', { key: 'Enter' })
  assert.equal((await state()).remaining, 1)
  await tap('edit-1')
  await type('edit-title', { text: '   ' })
  await type('edit-title', { key: 'Enter' })
  assert.equal((await active('save-edit')).props.disabled, true)
  await type('edit-title', { text: draft })
  const sample = async expected => {
    for (let i = 0; i < 40; i++) {
      await settle()
      const { resources, derives } = await ask({ op: 'state' })
      const { width, accessibilityTextSize } = resources.viewport
      assert(width > 0 && typeof accessibilityTextSize === 'boolean')
      if (expected !== undefined && expected !== accessibilityTextSize) {
        await delay(150)
        continue
      }
      assert.equal(derives.split, width >= 620 && !accessibilityTextSize)
      assert.equal((await active('edit-title')).props.value, draft)
      const save = await active('save-edit')
      assert(!save.props.disabled)
      // vx-bot/NOTE: UIKit owns alert actions outside the app layout. Check the native activation reply instead.
      if (android) {
        const layout = await ask({ op: 'layout' })
        checkAndroidAction(layout, save.id)
        checkAndroidAction(layout, (await active('cancel-edit')).id)
      }
      return { width, accessibilityTextSize, split: derives.split }
    }
    throw new Error('Text size did not change in the preview')
  }
  const layouts = [await sample()]
  const poses = await withFolds?.({ ask, sample })
  if (withLargeText) {
    await withLargeText(async () => layouts.push(await sample(true)))
    layouts.push(await sample(layouts[0].accessibilityTextSize))
  }
  await tap('save-edit')
  const saved = await state()
  assert.deepEqual(saved.items[0], { ...done.items[0], title: draft })
  assert.equal(saved.remaining, 1)
  await tap('edit-2')
  await type('edit-title', { text: 'Discard this' })
  await tap('cancel-edit')
  assert.deepEqual(await state(), saved)
  await tap('remove-2')
  assert.equal((await state()).remaining, 0)
  return {
    action: android ? 'layout' : 'native-confirmation',
    blankRejected: true,
    saved: true,
    cancelled: true,
    ...(poses ? { poses } : {}),
    layouts
  }
}

export const checkAndroidAction = ({ nodes, viewport }, id) => {
  const row = nodes.find(item => item.id === id)
  assert(
    row && row.visible !== false && row.enabled !== false,
    'Missing active inline action ' + id
  )
  const { x, y, w, h } = row
  assert(w > 0 && h > 0)
  assert(x >= 0 && x + w <= viewport.w, 'Inline action exceeds width')
  assert(y >= 0 && y + h <= viewport.h, 'Inline action exceeds height')
}

// vx-bot/NOTE: This drive runs against synthetic state in one process. A Mac resize is recorded separately from simulator fold poses.
export const checkReminders = async ({
  node,
  ask,
  settle,
  control,
  check,
  withFolds,
  withLargeText,
  resize,
  android
}) => {
  const counts = []
  const board = async () => {
    await settle()
    return (await ask({ op: 'state' })).resources.board
  }
  const active = async name => {
    const result = await node(name)
    assert(result, 'Missing Reminders element ' + name)
    return result
  }
  const tap = async name => {
    const id = (await active(name)).id
    await ask({ op: 'tap', id })
    await settle()
  }
  const type = async (name, text) => {
    await ask({ op: 'type', id: (await active(name)).id, text })
  }
  const wait = async (revision, label) => {
    const until = Date.now() + (revision === 1 ? 115000 : 30000)
    let seen
    while (Date.now() < until) {
      check()
      if ((await control('/status')).confirmed === revision) {
        const data = await board()
        if (
          label === null &&
          (await node('notes'))?.props.value === 'Review the invoice'
        )
          return
        seen = (await node('count'))?.props.text
        if (label !== null && seen === label) {
          assert.equal(data.remaining, parseInt(label, 10))
          counts.push(label)
          return
        }
      }
      await delay(200)
    }
    throw Error(
      'Missing Reminders revision ' + revision + ' saw ' + String(seen)
    )
  }
  await wait(1, '0 left')
  await type('new-reminder', 'Renew subscription')
  await tap('add')
  assert.equal((await board()).items[0].title, 'Renew subscription')
  await tap('edit-1')
  await type('notes', 'Review the invoice')
  const { layouts, poses } = await sampleEditor({
    ask,
    settle,
    node,
    active,
    android,
    resize,
    withFolds,
    withLargeText,
    listId: 'new-reminder',
    bodyId: 'notes',
    draft: 'Review the invoice'
  })
  await control('/advance', { next: 1 })
  await wait(2, null)
  await tap('save')
  assert.equal((await board()).items[0].note, 'Review the invoice')
  await wait(2, '1 open')
  await type('search', 'INVOICE')
  await active('title-1')
  await type('search', '')
  await tap('toggle-1')
  assert.equal((await board()).remaining, 0)
  await tap('delete-1')
  assert.equal((await board()).items.length, 0)
  await control('/advance', { next: 2 })
  await wait(3, '7 open')
  await control('/advance', { next: 3 })
  await wait(4, '0 left')
  assert.deepEqual((await board()).items, [])
  check()
  return {
    counts,
    retained: true,
    editor: { saved: true, layouts, ...(poses ? { poses } : {}) }
  }
}

const sampleEditor = async ({
  ask,
  settle,
  node,
  active,
  android,
  resize,
  withFolds,
  withLargeText,
  listId,
  bodyId,
  draft
}) => {
  const sample = async expected => {
    for (let i = 0; i < 50; i++) {
      await settle()
      const { resources, derives } = await ask({ op: 'state' })
      const { width, accessibilityTextSize } = resources.viewport
      if (expected !== undefined && expected !== accessibilityTextSize) {
        await delay(140)
        continue
      }
      assert(width > 0)
      const split = width >= 620 && !accessibilityTextSize
      assert.equal(derives.wide, split)
      assert.equal(!!(await node(listId)), split)
      assert.equal((await active(bodyId)).props.value, draft)
      const save = await active('save')
      assert(!save.props.disabled)
      if (android || resize)
        checkAndroidAction(await ask({ op: 'layout' }), save.id)
      return { width, accessibilityTextSize, split }
    }
    throw Error('The editor layout did not settle')
  }
  const layouts = [await sample()]
  const poses = await withFolds?.({ ask, sample })
  if (withLargeText) {
    await withLargeText(async () => layouts.push(await sample(true)))
    layouts.push(await sample(layouts[0].accessibilityTextSize))
  }
  if (resize)
    for (const width of [390, 619, 620, 880, 390]) {
      await resize(width)
      const layout = await sample()
      assert.equal(layout.width, width)
      layouts.push(layout)
    }

  return { layouts, poses }
}

export const checkNotes = async ({
  node,
  ask,
  settle,
  control,
  check,
  ...layout
}) => {
  const active = async id => {
    const field = await node(id)
    assert(field, 'Missing Notes control ' + id)
    return field
  }
  const tap = async name => {
    await ask({ op: 'tap', id: (await active(name)).id })
    await settle()
  }
  const type = async (name, text) => {
    await ask({ op: 'type', id: (await active(name)).id, text })
    await settle()
  }
  const counts = []
  const wait = async (revision, expected) => {
    const until = Date.now() + (revision === 1 ? 115000 : 30000)
    while (Date.now() < until) {
      check()
      if ((await control('/status')).confirmed === revision) {
        await settle()
        if (
          !expected &&
          (await node('body'))?.props.value === 'Meet at the pier'
        )
          return
        if (expected && (await node('count'))?.props.text === expected) {
          counts.push(expected)
          return
        }
      }
      await delay(180)
    }
    throw Error('Missing Notes revision ' + revision)
  }
  await wait(1, '0 notes')
  await tap('new')
  await type('title', 'Ferry times')
  await type('folder', 'Trips')
  await type('body', 'Meet at the pier')
  const { layouts, poses } = await sampleEditor({
    ...layout,
    ask,
    settle,
    node,
    active,
    listId: 'library',
    bodyId: 'body',
    draft: 'Meet at the pier'
  })
  await control('/advance', { next: 1 })
  await wait(2, null)
  await tap('save')
  await wait(2, 'Live 1 note')
  assert.equal((await active('body-1')).props.text, 'Meet at the pier')
  await tap('folder-Trips')
  await type('search', 'PIER')
  await active('title-1')
  await tap('pin-1')
  await tap('pinned')
  await tap('trash-1')
  await active('empty')
  await tap('trash')
  await tap('restore-1')
  await tap('all')
  await active('title-1')
  await control('/advance', { next: 2 })
  await wait(3, 'Live 7 notes')
  await control('/advance', { next: 3 })
  await wait(4, '0 notes')
  await active('empty')
  return {
    counts,
    retained: true,
    editor: { saved: true, layouts, ...(poses ? { poses } : {}) }
  }
}
