import assert from 'node:assert/strict'

const name = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const reserved = new Set(['inventory', 'constructor', 'prototype', 'compiled'])
export const isProduct = key =>
  typeof key === 'string' &&
  key.length <= 63 &&
  name.test(key) &&
  !reserved.has(key)

const folders = {
  app: 'apps',
  showcase: 'apps-showcases',
  suite: 'apps-suites',
  platform: 'apps-platforms',
  widget: 'apps-widgets',
  pod: 'apps-pods',
  internal: 'apps-internals',
  vezham: 'apps-vezham'
}
const group = segment =>
  /^[a-z0-9][a-z0-9.-]*$/.test(segment) && !segment.endsWith('.')

export const location = (key, category = 'app', directory = '') => {
  assert(
    isProduct(key) && Object.hasOwn(folders, category),
    'Invalid native product or category'
  )
  const parts = directory ? directory.split('/') : []
  assert(parts.every(group), 'Invalid native project group')
  return {
    path: [folders[category], ...parts, key + '-native'].join('/'),
    offset: '../'.repeat(parts.length + 2)
  }
}
