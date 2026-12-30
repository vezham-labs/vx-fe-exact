import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

import { previewData, previewTarget } from './catalog.mjs'

const edge = (graph, project, rules) =>
  assert(
    graph.dependencies[project]?.some(d => d.target === rules),
    project + ' must depend on ' + rules + ' in the Nx graph'
  )

export const inventory = (graph, hostId, projects) => {
  const ids = new Set([hostId.toLowerCase()])
  const claim = app => {
    assert(
      typeof app?.id === 'string' && app.id.trim() && app.id === app.app?.id,
      'Missing or inconsistent application ID'
    )
    const id = app.id.toLowerCase()
    assert(!ids.has(id), 'Duplicate app ID ' + app.id)
    ids.add(id)
    return app.id
  }
  const expected = Object.entries(graph.nodes)
    .filter(([, node]) => node.data.tags?.includes('native-go:preview'))
    .map(([name]) => name)
    .sort()
  assert(expected.length, 'No Native Go projects in the Nx graph')
  assert.deepEqual(
    projects.map(p => p.key + '-native').sort(),
    expected,
    'Nx and Native Go disagree on registered projects'
  )
  return projects
    .map(({ key, path, app, connected, data }) => {
      const project = key + '-native'
      const meta = graph.nodes[project].data
      assert.equal(meta.root, path, 'Wrong project root for ' + project)
      const offset = '../'.repeat(path.split('/').length)
      const target = meta.targets['exact2-preview'] ?? meta.targets.preview
      const template = previewTarget(offset)
      assert.equal(
        target?.executor,
        template.executor,
        project + ' preview executor'
      )
      assert.equal(target?.options?.cwd, path, project + ' preview cwd')
      for (const [family, config] of Object.entries(template.configurations))
        assert.equal(
          target.configurations?.[family]?.command,
          config.command,
          project + ' preview ' + family
        )
      const rules = '@vx/' + key
      const shared = 'packages/vx/products/' + key
      assert.equal(
        graph.nodes[rules]?.data.root,
        shared,
        project + ' needs its own shared package'
      )
      assert.equal(
        resolve(path, app.typescript?.sources?.core ?? ''),
        resolve(shared, 'src'),
        project + ' rules path'
      )
      edge(graph, project, rules)
      const web = graph.nodes[key] ? key : null
      if (web) edge(graph, web, rules)
      return {
        project,
        web,
        rules,
        path,
        appId: claim(app),
        connectedAppId: connected ? claim(connected) : null,
        previewModule: data,
        minimumOS: Object.fromEntries(
          Object.entries(app.host ?? {}).map(([platform, host]) => [
            platform,
            host.minimumOS
          ])
        ),
        targets: Object.keys(template.configurations)
      }
    })
    .sort((a, b) => a.project.localeCompare(b.project))
}

if (import.meta.main) {
  // vx-bot/NOTE: Nx has already resolved the workspace. Never recalculate it from this package directory.
  const { readCachedProjectGraph } = await import('@nx/devkit')
  const { host, products, home, pin, json } = await import('./previews.mjs')
  const root = resolve(home, '../..')
  const projects = Object.entries(products)
    .filter(([, dir]) => dir !== home)
    .map(([key, dir]) => {
      const file = join(dir, 'connected/app.json')
      return {
        key,
        path: relative(root, dir),
        app: json(join(dir, 'app.json')),
        connected: existsSync(file) ? json(file) : null,
        data: previewData(dir)
      }
    })
  const rows = inventory(readCachedProjectGraph(), host.id, projects)
  console.log(
    JSON.stringify({ exact: pin, host: host.id, projects: rows }, null, 2)
  )
}
