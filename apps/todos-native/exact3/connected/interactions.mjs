import assert from 'node:assert/strict'

import {
  inputDelay,
  p95,
  scrollFrames
} from '../../../../vx/tools/native-kit/browser-measure.mjs'

export { browserMemory } from '../../../../vx/tools/native-kit/browser-measure.mjs'

export const elapsed = start => Math.round(performance.now() - start)
export const exerciseWeb = async page => {
  const scrollFrameP95Ms = await scrollFrames(page.getByTestId('tasks'))
  const input = page.getByTestId('new-todo')
  const inputTwoFramesP95Ms = await inputDelay(
    input,
    '',
    'abcdefghijklmnopqrst'
  )
  await input.fill('')
  return { scrollFrameP95Ms, inputTwoFramesP95Ms }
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
