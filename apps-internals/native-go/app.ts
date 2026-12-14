import type { Answer, Sources } from './app.contract.d.ts'

export const grants = ''

let units = 3

const sources: Sources = {
  inventory: () => ({ units, low: units <= 2 }),
  adjust: ([delta]) => {
    units = Math.max(0, units + delta)
    return { units }
  }
}

export const answer: Answer = (source, args, store, storage, native) =>
  sources[source](args, store, storage, native)
