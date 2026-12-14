import { bake, checkout } from './previews.mjs'

const [platform, target, out] = process.argv.slice(2)
await bake(checkout(), platform, target, out)
