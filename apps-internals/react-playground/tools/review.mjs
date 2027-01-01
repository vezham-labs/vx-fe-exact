import { join } from 'node:path'

import { serve } from '../../../vx/tools/native-kit/mac-review/site.mjs'

const root = join(import.meta.dirname, '..')
const test = process.argv.includes('--check')
const { server, url: origin } = await serve(
  join(root, '.output/public'),
  [
    ['/review', join(import.meta.dirname, 'review.html')],
    ['/native', join(root, '../../dist/native-playground/index.html')]
  ],
  test ? 0 : 8099
)
const url = origin + 'review'
if (test) {
  try {
    const { compare } = await import('./compare.mjs')
    await compare(url)
  } finally {
    server.close()
  }
} else console.log('Open', url)
