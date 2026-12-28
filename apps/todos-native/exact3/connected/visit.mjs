import assert from 'node:assert/strict'

// vx-bot/NOTE: The timed 60-step traversal can skip viewports. Verify every key and label separately.
const check = (windows, expected) => {
  const seen = new Set()
  let peak = 0
  for (const rows of windows) {
    assert(
      rows.length > 0 && rows.length < expected.size,
      'Expected a bounded window of tasks'
    )
    peak = Math.max(peak, rows.length)
    assert.equal(new Set(rows.map(([id]) => id)).size, rows.length)
    for (const [id, title] of rows) {
      assert(expected.has(id), 'Unknown mounted task')
      assert.equal(expected.get(id), title)
      seen.add(id)
    }
  }
  assert.equal(seen.size, expected.size, 'Traversal skipped tasks')
  return peak
}

export const visitWeb = async (page, expected) => {
  const windows = await page.getByTestId('tasks').evaluate(async list => {
    const frame = () => new Promise(requestAnimationFrame)
    const windows = []
    const readAt = async offset => {
      list.scrollTop = offset
      await frame()
      await frame()
      const rows = Array.from(
        list.querySelectorAll('[data-testid^="title-"]'),
        element => [element.dataset.testid.slice(6), element.textContent]
      )
      return { rows, top: list.scrollTop }
    }
    let offset = 0
    for (let i = 0; i < 500; i++) {
      const { rows, top } = await readAt(offset)
      windows.push(rows)
      const rest = list.scrollHeight - list.clientHeight - top
      if (rest < 2) {
        return windows
      }
      offset = top + list.clientHeight * 0.8
    }
    throw new Error('Browser traversal did not reach the end')
  })
  return check(windows, expected)
}

export const visitMac = async ({ send }, expected) => {
  const windows = []
  const testId = 'tasks'
  await send('scroll', { testId, offset: 0 })
  for (let i = 0; i < 500; i++) {
    const { nodes } = await send('layout')
    const list = nodes.find(row => row.testId === testId)
    assert(list?.viewportHeight > 0)
    const { texts } = await send('show')
    const labels = new Set(texts)
    const rows = nodes
      .filter(n => n.testId.startsWith('title-'))
      .map(n => {
        const key = n.testId.slice(6)
        const label = expected.get(key)
        assert(labels.has(label), 'Missing Mac task title for ' + key)
        return [key, label]
      })
    windows.push(rows)
    if (list.contentHeight - list.viewportHeight - list.offsetY < 2) {
      return check(windows, expected)
    }
    await send('scroll', { testId, deltaY: list.viewportHeight * 0.8 })
  }
  throw new Error('Mac traversal did not reach the end')
}

// vx-bot/NOTE: Actions on a recycled view must still target the visible task. Leave these two disposable edits unsent.
export const editLast = async (expected, web, mac, host) => {
  const title = 'Shared 1000'
  const [id] = Array.from(expected).find(([, value]) => value === title)
  await web.page.getByTestId('toggle-' + id).click()
  await web.wait('999 left · 1 queued · revision 1000')
  await web.page.getByTestId('tasks').evaluate(list => {
    list.scrollTop = list.scrollHeight
  })
  await web.page.getByTestId('remove-' + id).click()
  await web.wait('999 left · 2 queued · revision 1000')
  await host.waitFor([title])
  await host.send('toggle', { testId: 'toggle-' + id })
  await host.waitFor(['Local workspace', '999 left · 1 queued · revision 1000'])
  await host.send('scroll', { testId: 'tasks', offset: 1000000 })
  await host.waitFor([title])
  await host.send('press', { testId: 'remove-' + id })
  await host.waitFor(['Local workspace', '999 left · 2 queued · revision 1000'])
  for (const state of [await web.read(), mac.read()]) {
    assert.equal(state.queue.length, 2)
    for (const [index, edit] of state.queue.entries()) {
      assert.equal(edit.resource_id, id)
      assert.equal(edit.title, title)
      assert.equal(edit.done, true)
      assert.equal(edit.deleted, index === 1)
      assert.equal(edit.base_version, index + 1)
    }
  }
}
