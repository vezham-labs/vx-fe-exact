import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'

const apps = {
  todos: {
    title: 'Connected Todos',
    files: [
      'connected.ts',
      'lab-session.ts',
      'generated/workspace.generated.ts'
    ]
  },
  reminders: { title: 'Shared Reminders', files: ['workspace.ts', 'index.ts'] }
}
const prepareMac = ({ api, folder, product = 'todos', workspaces = false }) => {
  assert(Object.hasOwn(apps, product))
  const { title, files } = apps[product]
  const root = resolve(import.meta.dirname, '../../..')
  const cache = join(root, 'apps/todos-native/target')
  const source = join(root, 'apps', product + '-native')
  const exact = realpathSync(
    process.env.EXACT || join(source, '.exact/checkout')
  )
  const config = join(source, 'connected')
  const dir = join(folder, 'connected-' + product)
  assert.match(api, /^http:\/\/127\.0\.0\.1:[0-9]+$/)
  mkdirSync(dir)
  for (const name of ['app.contract', 'app.json'])
    copyFileSync(join(config, name), join(dir, name))
  // vx-bot/NOTE: Keep the lab crate owner separate from the real Todos client when the cache is shared.
  const launcher = readFileSync(join(source, 'exact.mjs'), 'utf8')
  const from = 'name: "' + product + '-native"'
  assert.equal(launcher.split(from).length, 2)
  writeFileSync(
    join(dir, 'exact.mjs'),
    launcher.replace(from, 'name: "' + product + '-connected"'),
    { mode: 0o700 }
  )
  for (const file of files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true })
    copyFileSync(
      join(root, 'packages/vx/products', product, 'src', file),
      join(dir, file)
    )
  }
  let template = readFileSync(join(config, 'app.ts.template'), 'utf8')
  if (workspaces) {
    assert.equal(product, 'todos')
    const marker = 'const workspaceMode = false'
    assert.equal(template.split(marker).length, 2)
    template = template.replace(marker, 'const workspaceMode = true')
  }
  assert.equal(template.split('LAB_ORIGIN').length, 2)
  writeFileSync(join(dir, 'app.ts'), template.replace('LAB_ORIGIN', api))
  return { dir, cache, exact, source, title, product }
}

const typecheck = (dir, source) =>
  execFileSync(
    resolve(source, '../../node_modules/.bin/tsc'),
    [
      '--ignoreConfig',
      '--strict',
      '--skipLibCheck',
      '--lib',
      'es2022,dom',
      '--target',
      'es2022',
      '--module',
      'esnext',
      '--moduleResolution',
      'bundler',
      '--noEmit',
      'app.ts'
    ],
    {
      cwd: dir,
      timeout: 90000,
      stdio: 'inherit'
    }
  )

export const buildMac = options => {
  const { dir, cache, exact, source, title, product } = prepareMac(options)
  const env = {
    ...process.env,
    EXACT: exact,
    CARGO_TARGET_DIR: cache,
    CARGO_BUILD_JOBS: '2',
    EXACT_SWIFT_JOBS: '1',
    EXACT_FEEDBACK: '0'
  }
  const exec = (file, args) =>
    execFileSync(file, args, {
      encoding: 'utf8',
      cwd: dir,
      env,
      timeout: 1200000,
      maxBuffer: 10 * 1024 * 1024
    })
  exec('./exact.mjs', [
    'contract',
    'types',
    'app.contract',
    '-o',
    'app.contract.d.ts'
  ])
  typecheck(dir, source)
  const output = exec('./exact.mjs', ['mac'])
  const found = output.match(/^local client: (.+\.app)$/m)
  assert(found, 'Missing connected macOS client')
  const app = realpathSync(found[1])
  assert(
    app.startsWith(realpathSync(env.CARGO_TARGET_DIR) + '/') &&
      app.endsWith('/app.vezham.' + product + '.lab/macos/' + title + '.app')
  )
  exec('codesign', ['--verify', '--strict', '--deep', app])
  return app
}

// vx-bot/NOTE: Bake only the data module and view for an existing development host.
export const bakeMacPlan = ({ api, folder, baker, workspaces = false }) => {
  const { dir, source } = prepareMac({ api, folder, workspaces })
  const out = join(folder, 'candidate')
  execFileSync(
    baker,
    [
      dir,
      '--out',
      out,
      '--platform',
      'macos',
      '--target',
      'aarch64-apple-darwin'
    ],
    { cwd: dir, timeout: 90000, stdio: ['ignore', 'ignore', 'inherit'] }
  )
  copyFileSync(join(out, 'app.contract.d.ts'), join(dir, 'app.contract.d.ts'))
  typecheck(dir, source)
  return out
}

export const macSession = async ({
  app,
  plan,
  folder,
  name,
  first,
  product = 'todos'
}) => {
  assert(Object.hasOwn(apps, product))
  const child = spawn(join(app, 'Contents/MacOS', apps[product].title), [], {
    cwd: folder,
    env: {
      PATH: process.env.PATH,
      HOME: folder,
      TMPDIR: folder,
      EXACT_AGENT: '1',
      ...(plan ? { EXACT_PLAN: plan } : {}),
      EXACT_AGENT_STORAGE: name,
      ...(first ? { EXACT_AGENT_STORAGE_FRESH: '1' } : {}),
      EXACT_FEEDBACK: '0'
    },
    stdio: ['pipe', 'pipe', 'inherit'],
    timeout: 100000
  })
  const exit = once(child, 'exit')
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const ask = async req => {
    if (req) child.stdin.write(JSON.stringify(req) + '\n')
    const { done, value } = await lines.next()
    assert(!done, 'Mac closed unexpectedly')
    const result = JSON.parse(value)
    assert(!result.error, result.error)
    return result
  }
  const read = async () => {
    const clock = await ask({ op: 'clock', data: true })
    assert.equal(clock.settled, true)
    return (await ask({ op: 'state' })).resources.data
  }
  const act = async (testId, event = { op: 'tap' }) => {
    const { nodes } = await ask({ op: 'tree' })
    const node = nodes.find(n => !n.inactive && n.props.testId === testId)
    assert(node, 'Missing control ' + testId)
    await ask({ ...event, id: node.id })
    return read()
  }
  const close = async () => {
    if (!child.stdin.destroyed && !child.stdin.writableEnded) child.stdin.end()
    await exit
  }
  try {
    const hello = await ask()
    assert(hello.ready && hello.views > 0)
    console.log('Started standalone macOS client', child.pid)
    return {
      read,
      act,
      close,
      advance: async ms => {
        assert(Number.isSafeInteger(ms) && ms > 0)
        const { clock } = await ask({ op: 'clock', data: true })
        assert(Number.isFinite(clock))
        await ask({ op: 'clock', to: clock + ms })
        return read()
      },
      tree: async () =>
        (await ask({ op: 'tree' })).nodes.filter(node => !node.inactive)
    }
  } catch (error) {
    await close()
    throw error
  }
}
