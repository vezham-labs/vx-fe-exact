import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'

import { hash, manifest } from '../../../vx/tools/native-kit/exact3-payload.mjs'
import { stageCrm } from '../../../vx/tools/native-kit/exact3-stage.mjs'
import { cli, env } from '../../../vx/tools/native-kit/exact3.mjs'

process.umask(0o077)
const folder = mkdtempSync(join(tmpdir(), 'vx-crm-drafts-'))
// vx-bot/NOTE: Rebuild the seven original files from the reviewed commit in a full clone.
// A shallow clone can supply the original artifact instead. Verify either output before loading it.
const historicalCompiler = () => {
  const root = realpathSync(process.env.CRM_RESTORE_EXACT3)
  const git = (...args) =>
    execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim()
  assert.equal(
    git('rev-parse', 'HEAD'),
    'c4ad19469dad4a860ec2389223e894a86c683187',
    'Use the approved v1.0 engine for recovery'
  )
  assert.equal(git('status', '--porcelain', '--untracked-files=no'), '')
  const bin = join(root, 'target/debug')
  return {
    cli: join(bin, 'exact'),
    env: {
      ...env,
      EXACT3: root,
      EXACT_ROOT: root,
      PATH: bin + delimiter + env.PATH
    }
  }
}
const compileSite = (dir, tools = { cli, env }) => {
  const output = join(dir, 'dist')
  execFileSync(tools.cli, ['--static-web', 'build', '.', '--out', output], {
    env: tools.env,
    cwd: dir,
    stdio: 'inherit'
  })
  return output
}
const previousSite = tools => {
  if (process.env.CRM_RESTORE_WEB) return resolve(process.env.CRM_RESTORE_WEB)
  assert(
    tools,
    'Supply CRM_RESTORE_WEB or set CRM_RESTORE_EXACT3 to the separate approved v1.0 SDK'
  )
  const dir = join(folder, 'legacy')
  const rev = '277d5f36d5ff8593be9b85f4bc983fb23944b451'
  const source = name =>
    execFileSync('git', ['show', rev + ':' + name], {
      encoding: 'utf8',
      cwd: import.meta.dirname
    })
  const product = 'apps/crm-native/exact3/'
  const config = JSON.parse(source(product + 'app.json'))
  assert.equal(config.app.id, 'app.vezham.crm')
  mkdirSync(join(dir, 'rules'), { recursive: true })
  for (const [name, text] of Object.entries({
    'app.contract': source(product + 'app.contract'),
    'app.ts': source(product + 'app.ts').replaceAll(
      "from '@vx/crm'",
      "from './rules/index'"
    ),
    'app.json': JSON.stringify({ ...config, host: { web: {} } }),
    'ui.contract': source('packages/vx/native/exact3/index.contract'),
    'controls.contract': source('packages/vx/native/exact3/controls.contract'),
    'controls.web.contract': source(
      'packages/vx/native/exact3/controls.web.contract'
    ),
    'rules/index.ts': source('packages/vx/products/crm/src/index.ts')
  }))
    writeFileSync(join(dir, name), text, { flag: 'wx' })
  const inputs = manifest(dir).map(({ file, sha256 }) => [file, sha256])
  assert.equal(
    hash(JSON.stringify(inputs)),
    'd699d644e6621742cde1fa608eb9443228073d715197cbfd8fd11e7a30fd296c',
    'Restore the original seven CRM sources before compiling'
  )
  return compileSite(dir, tools)
}
const load = dir => {
  const files = manifest(dir)
  const digest = hash(JSON.stringify(files))
  assert(files.some(entry => entry.file === 'index.html'))
  const assets = new Map(
    files.map(({ file }) => [
      file === 'index.html' ? '/' : '/' + file,
      readFileSync(join(dir, file))
    ])
  )
  return { digest, assets }
}

let browser, server
try {
  assert(
    process.env.CRM_RESTORE_EXACT3 ||
      (process.env.CRM_RESTORE_WEB && process.env.CRM_STABLE_WEB),
    'CRM recovery requires both archived sites or the approved v1.0 SDK'
  )
  stageCrm(folder, 'web')
  const next = load(compileSite(folder))
  const tools = process.env.CRM_RESTORE_EXACT3
    ? historicalCompiler()
    : undefined
  const old = load(previousSite(tools))
  const stableSite = () => {
    if (process.env.CRM_STABLE_WEB) return resolve(process.env.CRM_STABLE_WEB)
    const dir = join(folder, 'stable')
    mkdirSync(dir)
    stageCrm(dir, 'web')
    return compileSite(dir, tools)
  }
  const stable = load(stableSite())
  assert.equal(
    stable.digest,
    '841e15ff148d5d74c40db084703927c115c9979c1ee62b426a6682b746648b61',
    'Use the approved durable v1.0 CRM site'
  )
  assert.notEqual(next.digest, stable.digest)
  assert.equal(
    old.digest,
    'ca55861435d10d718ac4d58767105188580dad9f97c530ffb08b0ead8ad32022',
    'Use the verified 277d5f36 CRM Exact web copy'
  )
  assert.notEqual(old.digest, next.digest)
  console.log('Exact CRM site', next.digest)
  let site = next
  server = createServer((req, res) => {
    const path = req.url.split('?')[0]
    const bytes = site.assets.get(path)
    res.writeHead(bytes ? 200 : 404, {
      'Content-Type': path.endsWith('.mjs')
        ? 'text/javascript'
        : 'text/html; charset=utf-8',
      'Cache-Control': 'no-store'
    })
    res.end(bytes)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({
    executablePath: process.env.CHROME || undefined
  })
  const context = await browser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 390, height: 844 }
  })
  const errors = []
  context.on('weberror', e => errors.push(e.error().message))
  await context.route('**/*', r =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort()
  )
  let page
  const id = name => page.getByTestId(name)
  const reopen = async version => {
    if (page) await page.close()
    site = version
    page = await context.newPage()
    page.setDefaultTimeout(6000)
    await page.goto(origin)
    await expect(id('open-1')).toBeVisible()
  }
  const open = async n => {
    await id('open-' + n).click()
    await expect(id('name')).toHaveText(n === 1 ? 'Mira Rao' : 'Leo Park')
  }
  const saved = 'Send the revised quote'
  const pending = 'நாளை • follow up'
  await reopen(next)
  await open(1)
  await id('draft').fill(saved)
  await id('save').click()
  await expect(id('note')).toHaveText(saved)
  await id('draft').fill(pending)
  await id('back').click()
  await open(2)
  await expect(id('draft')).toHaveValue('')
  await id('draft').fill('Second contact')
  await id('workspace').click()
  await expect(id('role')).toHaveText('Viewer')
  await id('open-1').click()
  await expect(id('name')).toHaveText('Sam Lee')
  await expect(id('draft')).toHaveCount(0)
  await expect(id('note')).toHaveCount(0)
  console.log(
    'PASS drafts stay with the contact and out of the viewer workspace'
  )
  await reopen(next)
  await open(1)
  await expect(id('note')).toHaveText(saved)
  await expect(id('draft')).toHaveValue(pending)
  await expect(id('sync')).toBeVisible()
  console.log(
    'PASS saved offline note and newer unsaved draft survived a fresh page'
  )
  await reopen(stable)
  await open(1)
  await expect(id('note')).toHaveText(saved)
  await expect(id('draft')).toHaveValue(pending)
  await reopen(next)
  await open(1)
  await expect(id('note')).toHaveText(saved)
  await expect(id('draft')).toHaveValue(pending)
  console.log(
    'PASS approved v1.0 rollback and candidate re-upgrade retained both CRM slots'
  )
  await reopen(old)
  await open(1)
  await expect(id('note')).toHaveCount(0)
  await expect(id('draft')).toHaveValue('')
  await id('draft').fill('Temporary legacy edit')
  await id('save').click()
  await expect(id('note')).toHaveText('Temporary legacy edit')
  await reopen(next)
  await open(1)
  await expect(id('note')).toHaveText(saved)
  await expect(id('draft')).toHaveValue(pending)
  console.log(
    'PASS rollback to 277d5f36 and re-upgrade restore both current slots without importing temporary legacy edits'
  )
  await id('save').click()
  await expect(id('note')).toHaveText(pending)
  await expect(id('draft')).toHaveValue('')
  await id('back').click()
  await open(2)
  await expect(id('draft')).toHaveValue('Second contact')
  await id('discard').click()
  await reopen(next)
  await open(2)
  await expect(id('draft')).toHaveValue('')
  await id('back').click()
  await open(1)
  await expect(id('draft')).toHaveValue('')
  await expect(id('note')).toHaveText(pending)
  await id('draft').fill('x'.repeat(241))
  await expect(id('too-long')).toBeVisible()
  await reopen(next)
  await open(1)
  await expect(id('draft')).toHaveValue('')
  await expect(id('note')).toHaveText(pending)
  await id('back').click()
  for (let n = 1; n <= 16; n++) {
    if (n === 9) await id('next').click()
    await id('open-' + n).click()
    await expect(id('draft')).toHaveValue('')
    await id('draft').fill('Unsent ' + n)
    await id('back').click()
  }
  await id('next').click()
  await id('open-17').click()
  await expect(id('limit')).toBeVisible()
  await expect(id('draft')).toBeDisabled()
  await reopen(next)
  await open(1)
  await expect(id('draft')).toHaveValue('Unsent 1')
  await id('discard').click()
  await id('back').click()
  await id('next').click()
  await id('open-9').waitFor()
  await id('next').click()
  await id('open-17').click()
  await expect(id('draft')).toBeEnabled()
  await expect(id('limit')).toHaveCount(0)
  console.log(
    'PASS a full draft list blocks entry without evicting another contact and reopens after discard'
  )
  assert.deepEqual(errors, [])
  console.log(
    'PASS submit, discard and oversized input preserve the last valid state'
  )
} finally {
  await browser?.close()
  server?.close()
  rmSync(folder, { recursive: true, force: true })
}
