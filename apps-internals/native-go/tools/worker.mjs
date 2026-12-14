import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

import { listen } from './pairing.mjs'
import {
  checkReceipt,
  checkout,
  hash,
  home,
  host,
  json,
  pin,
  products,
  stage
} from './previews.mjs'
import { transport } from './transport.mjs'

const exec = promisify(execFile)
const targets = {
  'aarch64-apple-darwin': 'macos',
  'aarch64-apple-ios-sim': 'ios',
  'aarch64-apple-ios': 'ios'
}
export const clientFor = path => {
  const client = json(path)
  assert.equal(
    client.protocol,
    2,
    'Rebuild the Native Go client before pairing'
  )
  assert.equal(client.bundle, host.id)
  assert.equal(client.exact, pin, 'Client uses a different Exact checkout')
  assert(Object.hasOwn(targets, client.target))
  assert.match(client.compatibilityId, /^[a-f0-9]{32}$/)
  return client
}

// vx-bot/NOTE: Signing, session and TLS credentials belong to their owners, never a preview compiler.
export const toolEnvironment = (source = process.env) =>
  Object.fromEntries(
    [
      'HOME',
      'PATH',
      'TMPDIR',
      'USER',
      'LOGNAME',
      'XDG_CACHE_HOME',
      'LANG',
      'LC_ALL',
      'SHELL',
      'RUSTUP_HOME',
      'CARGO_HOME',
      'DEVELOPER_DIR',
      'SDKROOT',
      'BUN_INSTALL',
      'MACOSX_DEPLOYMENT_TARGET'
    ]
      .filter(k => source[k] !== undefined)
      .map(k => [k, source[k]])
  )
export const resolveCompiler = () => {
  const local = join(homedir(), '.bun-1.4.2/bin/bun')
  const bun = process.env.BUN || (existsSync(local) ? local : 'bun')
  const env = {
    ...toolEnvironment(),
    EXACT: checkout(toolEnvironment()),
    EXACT_FEEDBACK: '0',
    EXACT_UPDATE_TRUST: 'development'
  }
  assert.equal(
    execFileSync(bun, ['--version'], { env, encoding: 'utf8' }).trim(),
    '1.4.2'
  )
  const code =
    "import {checkout,compiler} from './tools/previews.mjs';console.log((await compiler(checkout())).baker)"
  const baker = execFileSync(bun, ['-e', code], {
    cwd: home,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit']
  }).trim()
  assert(lstatSync(baker).isFile())
  return { baker, env }
}

const fingerprint = (project, source) => {
  const files = ['app.ts', 'app.contract', 'app.json', 'tsconfig.json']
  if (project === 'todos') {
    const root = '../../packages/vx/products/todos/src'
    assert.deepEqual(json(join(source, 'app.json')).typescript.sources, {
      core: root
    })
    assert.deepEqual(
      json(join(source, 'tsconfig.json')).compilerOptions.paths,
      { '@vx/todos': [root + '/index.ts'] }
    )
    files.push(root + '/index.ts')
  }
  return hash(
    JSON.stringify(
      files.map(name => {
        const path = resolve(source, name)
        assert.equal(
          realpathSync(path),
          path,
          'Preview sources must be regular files'
        )
        return hash(readFileSync(path))
      })
    )
  )
}

export const compile = async ({
  project,
  source,
  client,
  compiler,
  dir,
  signal
}) => {
  const tmp = mkdtempSync(join(dir, 'bake-'))
  try {
    const input = join(tmp, project),
      out = join(tmp, 'compiled')
    stage(source, input)
    await exec(
      compiler.baker,
      [
        input,
        '--out',
        out,
        '--platform',
        client.target === 'aarch64-linux-android'
          ? 'android'
          : targets[client.target],
        '--target',
        client.target
      ],
      { env: compiler.env, signal, timeout: 90000, maxBuffer: 1024 * 1024 }
    )
    const load = name => readFileSync(join(out, 'app.' + name))
    const receipt = load('module.json'),
      plan = load('plan'),
      module = load('hbc')
    checkReceipt(JSON.parse(receipt), plan, module)
    return {
      receipt: receipt.toString('base64'),
      plan: plan.toString('base64'),
      module: module.toString('base64')
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

// vx-bot/NOTE: Watch only the current preview's declared inputs. Never serve source files or build diagnostics.
export const startWorker = async ({
  project,
  source = products[project],
  client,
  compiler = resolveCompiler(),
  log = console.log,
  createListener,
  onInvite,
  interval = 500
}) => {
  const endpoint = transport(client)
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'vx-go-'))
  const abort = new AbortController()
  const server = await listen({
    project,
    client,
    createListener,
    ...endpoint,
    onChange: event => {
      if (event === 'paired') {
        rmSync(join(dir, 'pair.txt'), { force: true })
        rmSync(join(dir, 'invite.png'), { force: true })
      }
      log(event)
    },
    onInvite: invite => onInvite(invite, dir)
  })
  let seen,
    job,
    closed = false
  const tick = async () => {
    let fingerprintBefore
    try {
      fingerprintBefore = fingerprint(project, source)
      if (seen === fingerprintBefore) return
      seen = fingerprintBefore
      const generation = await compile({
        project,
        source,
        client,
        compiler,
        dir,
        signal: abort.signal
      })
      if (closed || fingerprint(project, source) !== fingerprintBefore) {
        seen = undefined
        return
      }
      server.publish(generation)
      log('Ready', project, seen.slice(0, 12))
    } catch (error) {
      if (closed) return
      if (!fingerprintBefore) {
        if (seen === 'missing') return
        seen = 'missing'
      }
      server.failed()
      log(
        'Compile failed',
        project,
        String(error.stderr || error.message).slice(0, 1200)
      )
    }
  }
  const update = () => {
    if (!job)
      job = tick().finally(() => {
        job = undefined
      })
    return job
  }
  const timer = interval ? setInterval(update, interval) : undefined
  void update()
  return {
    dir,
    update,
    revoke: server.revoke,
    close: async () => {
      if (closed) return
      closed = true
      clearInterval(timer)
      abort.abort()
      await Promise.all([server.close(), job])
      rmSync(dir, { recursive: true, force: true })
    }
  }
}

export const showInvitation = (
  invite,
  dir,
  { render = execFile, log = console.log } = {}
) => {
  const { project, port, id, code, invitation } = invite
  assert(
    Object.hasOwn(products, project) &&
      Number.isInteger(port) &&
      port > 1023 &&
      port <= 65535 &&
      /^[a-f0-9]{32}$/.test(id) &&
      invitation ===
        'vxnativego://pair/' + project + '?port=' + port + '&id=' + id &&
      typeof code === 'string' &&
      code.startsWith([project, port, id, ''].join('.')) &&
      code.split('.').length === 4 &&
      /^[a-f0-9]{64}$/.test(code.split('.').at(-1)),
    'Invalid preview invitation'
  )
  const path = join(dir, 'pair.txt')
  writeFileSync(path, code, { mode: 0o600, flag: 'wx' })
  const qr = join(dir, 'invite.png')
  // vx-bot/NOTE: A slow renderer can finish after pairing or rotation. Only publish the active invitation.
  const staging = join(dir, 'render-' + id + '.png')
  const controller = new AbortController()
  render(
    'swift',
    [join(home, 'tools/qr.swift'), invitation, staging],
    { env: toolEnvironment(), timeout: 30000, signal: controller.signal },
    error => {
      if (error || controller.signal.aborted || !existsSync(staging)) {
        rmSync(staging, { force: true })
        return
      }
      renameSync(staging, qr)
      log('QR invitation', qr)
    }
  )
  log(
    'Native Go ·',
    invite.project,
    '· single-use invitation expires in 2 minutes'
  )
  log(
    'Choose Pair in Native Go and paste the private code. Copy on this Mac with'
  )
  log('pbcopy < "' + path + '"')
  return () => {
    if (controller.signal.aborted) return
    controller.abort()
    for (const file of [staging, path, qr]) rmSync(file, { force: true })
  }
}
