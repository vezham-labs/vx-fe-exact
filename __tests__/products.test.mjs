import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

import { fields } from '../apps-internals/native-go/tools/catalog.mjs'

const read = file => JSON.parse(readFileSync(file, 'utf8'))

it.each(['todos', 'reminders', 'notes'])(
  'binds %s to its own shared rules and Apple identity',
  product => {
    const root = 'apps/' + product + '-native'
    const shared = 'packages/vx/products/' + product
    const identity = 'app.vezham.' + product
    const app = read(root + '/app.json')
    expect(app.id).toBe(identity)
    expect(app.app.id).toBe(identity)
    expect(read(shared + '/package.json')).toMatchObject({
      name: '@vx/' + product,
      private: true
    })
    expect(fields(product, root).rules).toBe(
      '../../' + shared + '/src/index.ts'
    )
  }
)
it('routes the Notes preview through the disposable adapter only', () => {
  const source = 'apps/notes-native'
  expect(fields('notes', source).data).toBe('app.preview.ts')
  expect(readFileSync(source + '/app.preview.ts', 'utf8')).toContain(
    "export const grants = ''"
  )
  expect(readFileSync(source + '/app.ts', 'utf8')).toContain('sqlite.open ')
})
