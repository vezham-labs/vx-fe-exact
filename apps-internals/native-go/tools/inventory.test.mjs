import assert from 'node:assert/strict'
import { test } from 'node:test'

import { previewTarget } from './catalog.mjs'
import { inventory } from './inventory.mjs'

const host = 'app.vezham.native.go'
const manifest = id => ({ id, app: { id } })
const fixture = (count = 1) => {
  const graph = { nodes: {}, dependencies: {} }
  const projects = Array.from({ length: count }, (_, index) => {
    const key = 'product-' + index
    const name = key + '-native'
    const path = 'apps/group/' + name
    const rules = '@vx/' + key
    const root = 'packages/vx/products/' + key
    const id = 'app.vezham.' + key
    const preview = previewTarget('../../../')
    preview.options.cwd = path
    graph.nodes[name] = {
      data: { root: path, tags: ['native-go:preview'], targets: { preview } }
    }
    graph.nodes[key] = { data: { root: 'apps/group/' + key } }
    graph.nodes[rules] = { data: { root } }
    graph.dependencies[name] = [{ target: rules }]
    graph.dependencies[key] = [{ target: rules }]
    const app = {
      ...manifest(id),
      typescript: { sources: { core: '../../../' + root + '/src' } }
    }
    return {
      key,
      path,
      app,
      connected: manifest(id + '.lab'),
      data: 'app.preview.ts'
    }
  })
  return { graph, projects, list: () => inventory(graph, host, projects) }
}
test('inventory validates nested paired apps and standalone clients at 60 products', () => {
  const { graph, list } = fixture(60)
  delete graph.nodes['product-0']
  const rows = list()
  assert.equal(rows.length, 60)
  assert.equal(rows[0].web, null)
  assert.equal(rows[1].web, 'product-1')
  assert.equal(rows[0].targets.length, 5)
})
test('inventory rejects ID collisions across products, connected clients and the host', () => {
  const { projects, list } = fixture(2)
  projects[0].connected = manifest(host.toUpperCase())
  assert.throws(list, /Duplicate app ID/)
  projects[0].connected = projects[1].app
  assert.throws(list, /Duplicate app ID/)
})
test('inventory rejects missing Nx edges and a missing target', () => {
  const { graph, list } = fixture()
  graph.dependencies['product-0'].pop()
  assert.throws(list, /must depend/)
  graph.dependencies['product-0'] = graph.dependencies['product-0-native']
  graph.dependencies['product-0-native'] = []
  assert.throws(list, /must depend/)
  delete graph.nodes['product-0-native'].data.targets.preview.configurations.duo
  assert.throws(list, /preview duo/)
})
test('inventory rejects unregistered projects and incorrect shared sources', () => {
  const { projects, list } = fixture()
  projects[0].app.typescript.sources.core = '../another-product'
  assert.throws(list, /rules path/)
  projects.pop()
  assert.throws(list, /disagree/)
})
