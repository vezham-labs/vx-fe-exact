import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { bundled, home, json, products, stage } from './previews.mjs'

// vx-bot/NOTE: Each example has one home route. Stock Android owns the outer shell and keeps both original screen bodies.
const screen = (source, id) => {
  const input = readFileSync(join(source, 'app.contract'), 'utf8')
  const route = 'routes nav\n  home "/"\n'
  assert(input.includes(route), 'Only a single home route is supported')
  const [declarations, body] = input
    .replace(route, '')
    .replace('  action follow(url: string)\n    nav = go(nav, url)\n', '')
    .split('  view\n')
  const [main, stack, pane, ...lines] = body.trimEnd().split('\n')
  assert(main.startsWith('    main testId="' + id + '" navigationKey='))
  assert.equal(stack, '      for e in stack(nav) key=e.id')
  assert(pane.startsWith('        column navigationKey='))
  // vx-bot/NOTE: A dialog outside the navigation stack belongs to the component.
  const start = lines.findIndex(line => /^ {6}[^ ]/.test(line))
  const dialogs = start < 0 ? [] : lines.splice(start)
  assert(lines.every(line => !line || line.startsWith('          ')))
  assert(dialogs.every(line => !line || line.startsWith('      ')))
  return (
    declarations +
    '  view\n    column height="100%" width="100%"\n' +
    lines
      .map(line => line.slice(4))
      .concat(dialogs)
      .join('\n') +
    '\n'
  )
}

export const stageStock = (dir, contract) => {
  stage(products.todos, dir)
  const manifest = json(join(dir, 'app.json'))
  manifest.host.android = { minimumOS: '12' }
  writeFileSync(join(dir, 'app.json'), JSON.stringify(manifest))
  for (const [name, source] of Object.entries(bundled)) {
    const folder = join(dir, name)
    mkdirSync(folder)
    writeFileSync(
      join(dir, name + '.contract'),
      screen(source, name === 'todos' ? 'root' : 'inventory')
    )
    copyFileSync(join(source, 'app.ts'), join(folder, 'data.ts'))
    contract([
      'types',
      join(source, 'app.contract'),
      '-o',
      join(folder, 'app.contract.d.ts')
    ])
  }
  for (const name of ['app.contract', 'app.test.contract', 'app.ts'])
    copyFileSync(join(home, 'tools/stock', name + '.template'), join(dir, name))
  copyFileSync(join(home, 'exact.mjs'), join(dir, 'exact.mjs'))
}

export const stageUsingLauncher = dir =>
  stageStock(dir, args =>
    execFileSync(join(home, 'exact.mjs'), ['contract', ...args], {
      cwd: home,
      stdio: 'inherit'
    })
  )
