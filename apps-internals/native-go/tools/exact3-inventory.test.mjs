import assert from 'node:assert/strict'
import { test } from 'node:test'

import { inventory } from './exact3/inventory.mjs'

const fixture = (count = 1) => {
  const graph = {
    nodes: { 'native-go': { data: { root: 'apps-internals/native-go' } } },
    dependencies: { 'native-go': [] }
  }
  const rows = Array.from({ length: count }, (_, i) => {
    const name = 'product-' + i
    const project = name + '-native'
    const path = 'apps-internals/ops/' + project
    const shared = '@vx/' + name
    const targets = {}
    for (const script of ['dev', 'dev-exact3-mac', 'preview'])
      targets[script] = {
        executor: 'nx:run-script',
        cache: false,
        continuous: true,
        options: { script },
        metadata: {
          scriptContent:
            'node ../../../apps-internals/native-go/tools/exact3/dev.mjs'
        }
      }
    graph.nodes[project] = { data: { root: path, tags: ['exact:3'], targets } }
    graph.nodes[shared] = { data: { root: 'packages/vx/products/' + name } }
    graph.dependencies['native-go'].push({ target: project })
    graph.dependencies[project] = [{ target: shared }]
    if (i % 2 === 0) {
      graph.nodes[name] = { data: { root: 'apps/' + name } }
      graph.dependencies[name] = [{ target: shared }]
    }
    return {
      name,
      shared,
      path,
      applicationId: 'app.vezham.' + name,
      androidApplicationId: 'app.vezham.product_' + i
    }
  })
  return { graph, rows }
}

test('verify 60 registered projects including grouped native-only and paired apps', () => {
  const { graph, rows } = fixture(60)
  const products = inventory(graph, rows)
  assert.equal(products.length, 60)
  assert.equal(products.filter(row => row.web).length, 30)
  assert.equal(products[1].web, null)
  assert.equal(products[58].web, 'product-58')
  assert.equal(products[58].shared, '@vx/product-58')
})

test('require every registered host, product and web dependency in the Nx graph', () => {
  for (const source of ['native-go', 'product-0-native', 'product-0']) {
    const { graph, rows } = fixture()
    graph.dependencies[source] = [{ target: '@vx/another' }]
    assert.throws(() => inventory(graph, rows), /must depend on/)
  }
  for (const name of ['native-go', 'product-0-native', '@vx/product-0']) {
    const { graph, rows } = fixture()
    graph.nodes[name].data.root = 'elsewhere'
    assert.throws(() => inventory(graph, rows), /Unexpected/)
  }
})

test('reject a stale or cached Exact 3 launcher and a missing runtime tag', () => {
  const { graph, rows } = fixture()
  const node = graph.nodes['product-0-native'].data
  for (const target of Object.values(node.targets)) {
    const saved = structuredClone(target)
    for (const patch of [
      { cache: true },
      { continuous: false },
      { metadata: { scriptContent: 'node exact2.mjs' } }
    ]) {
      Object.assign(target, patch)
      assert.throws(() => inventory(graph, rows), /must launch Exact 3/)
      Object.assign(target, saved)
    }
  }
  node.tags = []
  assert.throws(() => inventory(graph, rows), /Missing exact:3/)
})

test('the explicit Mac preview configuration must launch from the correct project', () => {
  const { graph, rows } = fixture()
  const node = graph.nodes['product-0-native'].data
  const preview = node.targets.preview
  preview.executor = 'nx:run-commands'
  preview.options = { cwd: node.root }
  preview.defaultConfiguration = 'macos'
  preview.configurations = {
    macos: { command: preview.metadata.scriptContent }
  }
  assert.equal(inventory(graph, rows).length, 1)
  preview.options.cwd = 'apps/other-native'
  assert.throws(() => inventory(graph, rows), /must launch Exact 3/)
  preview.options.cwd = node.root
  preview.configurations.macos.command = 'node exact2.mjs'
  assert.throws(() => inventory(graph, rows), /must launch Exact 3/)
})

test('reject a project cycle even when imports use different files and the edge is dynamic', () => {
  const { graph, rows } = fixture()
  graph.nodes['@vx/native-kit'] = { data: { root: 'vx/tools/native-kit' } }
  graph.dependencies['@vx/native-kit'] = [{ target: 'npm:node' }]
  graph.dependencies['product-0-native'].push({ target: '@vx/native-kit' })
  assert.doesNotThrow(() => inventory(graph, rows))
  graph.dependencies['@vx/native-kit'].push({
    target: 'native-go',
    type: 'dynamic'
  })
  assert.throws(
    () => inventory(graph, rows),
    /Nx dependency cycle: .*native-go/
  )
})
