import { readCachedProjectGraph } from '@nx/devkit'
import assert from 'node:assert/strict'
import { relative, resolve } from 'node:path'

import {
  compatibilityId,
  protocol,
  revision
} from '../../../../vx/tools/native-kit/exact3-runtime.mjs'
import { macCatalog } from './projects.mjs'
import { builtins, productDefinition, validateRegistry } from './registry.mjs'

const root = resolve(import.meta.dirname, '../../../..')
const host = 'native-go'

const edge = (graph, source, target) => {
  assert(
    graph.dependencies[source]?.some(link => link.target === target),
    source + ' must depend on ' + target + ' in the Nx graph'
  )
}

const checkLaunch = (node, project, target, command) => {
  const task = node.targets?.[target]
  const message = project + ':' + target + ' must launch Exact 3'
  assert(task?.continuous === true && task.cache === false, message)
  // vx-bot/NOTE: The two adapters retain an explicit Mac configuration.
  // Generated apps use Nx's package script executor for all three commands.
  if (target === 'preview' && task.executor === 'nx:run-commands') {
    assert(
      task.options?.cwd === node.root &&
        task.defaultConfiguration === 'macos' &&
        task.configurations?.macos?.command === command,
      message
    )
    return
  }
  assert(
    task.executor === 'nx:run-script' &&
      task.options?.script === target &&
      task.metadata?.scriptContent === command,
    message
  )
}

// vx-bot/NOTE: Nx groups many modules under one project. An acyclic file graph
// can still send a product back through its own release or lab runner.
const checkGraph = ({ nodes, dependencies }) => {
  const complete = new Set()
  const trail = new Set()
  const visit = name => {
    if (complete.has(name)) return
    if (trail.has(name)) {
      const cycle = [...trail].slice([...trail].indexOf(name))
      throw new Error('Nx dependency cycle: ' + [...cycle, name].join(' -> '))
    }
    trail.add(name)
    for (const { target } of dependencies[name] ?? [])
      if (Object.hasOwn(nodes, target)) visit(target)
    trail.delete(name)
    complete.add(name)
  }
  for (const name of Object.keys(nodes)) visit(name)
}

export const inventory = (graph, registrations) => {
  checkGraph(graph)
  assert.equal(
    graph.nodes[host]?.data.root,
    'apps-internals/native-go',
    'Unexpected Native Go root'
  )
  return validateRegistry(registrations).map(row => {
    const { name, path, shared } = row
    const project = name + '-native'
    const node = graph.nodes[project]?.data
    assert.equal(node?.root, path, 'Unexpected Nx root for ' + project)
    assert(node.tags?.includes('exact:3'), 'Missing exact:3 on ' + project)
    assert.equal(shared, '@vx/' + name)
    assert.equal(
      graph.nodes[shared]?.data.root,
      'packages/vx/products/' + name,
      'Unexpected shared rules for ' + project
    )
    edge(graph, host, project)
    edge(graph, project, shared)
    const web = Object.hasOwn(graph.nodes, name) ? name : null
    if (web) edge(graph, web, shared)
    const command =
      'node ' +
      '../'.repeat(path.split('/').length) +
      'apps-internals/native-go/tools/exact3/dev.mjs'
    for (const target of ['dev', 'dev-exact3-mac', 'preview'])
      checkLaunch(node, project, target, command)
    return { ...row, project, web }
  })
}

// vx-bot/NOTE: Read the graph that launched this Nx target. Do not run another
// project discovery from the host's package directory.
export const workspaceInventory = () => {
  const catalog = macCatalog()
  const registrations = [...builtins, ...catalog.keys].map(name => {
    const folder = catalog.path(name)
    if (!builtins.includes(name)) catalog.read(name)
    return { ...productDefinition(folder, name), path: relative(root, folder) }
  })
  return inventory(readCachedProjectGraph(), registrations)
}

if (import.meta.main)
  console.log(
    JSON.stringify(
      {
        revision,
        protocol,
        compatibilityId,
        products: workspaceInventory()
      },
      null,
      2
    )
  )
