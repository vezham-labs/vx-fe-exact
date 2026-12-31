import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

export const p95 = values => {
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

export const scrollFrames = async (viewport, reset = true) => {
  const frames = await viewport.evaluate(async (list, restore) => {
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
    if (restore) list.scrollTop = top
    return results
  }, reset)
  assert.equal(frames.length, 60)
  return p95(frames)
}

export const inputDelay = async (input, initial, keys) => {
  const delays = []
  let typed = initial
  for (const key of keys) {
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
  assert.equal(await input.inputValue(), typed)
  return p95(delays)
}
