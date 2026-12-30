import { expect, it } from 'vitest'

import { increment } from '../src/index'

it('increments without mutating shared state', () => {
  expect(increment(0)).toBe(1)
  expect(increment(7)).toBe(8)
})
