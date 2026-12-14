import type { Answer, Sources } from './app.contract.d.ts'

export const grants = ''

export const createInventory = (): Sources => {
  let units = 3

  return {
    inventory: () => ({ units, low: units <= 2 }),
    adjust: ([delta]) => {
      units = Math.max(0, units + delta)
      return { units }
    }
  }
}

const sources = createInventory()

export const answer: Answer = (source, args, store, storage, native) =>
  sources[source](args, store, storage, native)
