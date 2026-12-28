import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

export const elapsed = start => Math.round(performance.now() - start)
const p95 = values => {
  assert(values.length >= 20 && values.every(n => Number.isFinite(n) && n >= 0))
  return (
    Math.ceil(
      [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1] *
        10
    ) / 10
  )
}

export const browserMemory = async session => {
  const { processInfo } = await session.send('SystemInfo.getProcessInfo')
  assert(processInfo.some(p => p.type === 'browser'))
  assert(processInfo.some(p => p.type === 'renderer'))
  const ids = processInfo.map(p => p.id)
  assert(ids.every(id => Number.isSafeInteger(id) && id > 0))
  const output = execFileSync('/bin/ps', ['-o', 'rss=', '-p', ids.join(',')], {
    encoding: 'utf8'
  })
  const samples = output.trim().split(/\s+/).map(Number)
  assert(samples.length === ids.length && samples.every(n => n > 0))
  return samples.reduce((a, b) => a + b, 0) * 1024
}

export const exerciseWeb = async page => {
  const viewport = page.getByTestId('tasks')
  const frames = await viewport.evaluate(async list => {
    if (list.scrollHeight < 4 * list.clientHeight || !list.clientHeight)
      throw new Error('Expected a long list')
    const results = []
    const top = list.scrollTop
    const move = fraction => {
      list.scrollTop = (list.scrollHeight - list.clientHeight) * fraction
      return new Promise(resolve =>
        requestAnimationFrame(time => resolve({ time, offset: list.scrollTop }))
      )
    }
    let previous = await move(0)
    for (let i = 1; i <= 60; i++) {
      const now = await move(i / 60)
      if (now.offset <= previous.offset) throw new Error('No scroll movement')
      results.push(now.time - previous.time)
      previous = now
    }
    if (Math.abs(list.scrollHeight - list.clientHeight - list.scrollTop) > 2)
      throw new Error('Did not reach end')
    list.scrollTop = top
    return results
  })
  const input = page.getByTestId('new-todo')
  const delays = []
  let typed = ''
  for (const key of 'abcdefghijklmnopqrst') {
    await input.evaluate((field, expected) => {
      if (field.value !== expected) throw new Error('Lost an editor update')
      field.finished = null
      field.addEventListener(
        'input',
        () => {
          const start = performance.now()
          field.finished = new Promise(resolve =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => resolve(performance.now() - start))
            )
          )
        },
        { once: true }
      )
    }, typed)
    await input.press(key)
    typed += key
    delays.push(await input.evaluate(field => field.finished))
  }
  assert.equal(await input.inputValue(), 'abcdefghijklmnopqrst')
  await input.fill('')
  return { scrollFrameP95Ms: p95(frames), inputTwoFramesP95Ms: p95(delays) }
}

export const exerciseMac = async ({ send, waitFor }) => {
  const testId = 'tasks'
  const layout = async () => {
    const { nodes } = await send('layout', { testId })
    assert.equal(nodes.length, 1)
    return nodes[0]
  }
  const rect = await layout()
  assert(
    rect.viewportHeight > 0 && rect.contentHeight > 4 * rect.viewportHeight
  )
  let last = rect
  const scroll = []
  let y = rect.offsetY
  for (let i = 1; i <= 60; i++) {
    const start = performance.now()
    await send('scroll', {
      testId,
      offset: ((last.contentHeight - last.viewportHeight) * i) / 60
    })
    scroll.push(performance.now() - start)
    last = await layout()
    const { offsetY } = last
    assert(offsetY > y, 'No Mac scroll movement')
    y = offsetY
  }
  assert(
    Math.abs(y - (last.contentHeight - last.viewportHeight)) < 2,
    'Mac list did not reach end'
  )
  await send('scroll', { testId, offset: 0 })
  const edits = []
  let text = ''
  for (const key of 'abcdefghijklmnopqrst') {
    text += key
    const start = performance.now()
    await send('type', { testId: 'new-todo', text })
    await waitFor([text], 3000)
    edits.push(performance.now() - start)
  }
  await send('type', { testId: 'new-todo', text: '' })
  const { view_count: views } = await send('metrics')
  assert(views > 0)
  return {
    views,
    scrollCommandP95Ms: p95(scroll),
    inputRoundTripP95Ms: p95(edits)
  }
}
