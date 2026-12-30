import { increment } from '@vx/crm'

export const incrementCount = (value: number) => ({
  value: increment(value)
})
