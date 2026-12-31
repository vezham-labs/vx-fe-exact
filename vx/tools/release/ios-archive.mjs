import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  appendFileSync,
  cpSync,
  existsSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'

import { stageAppleDeployment } from '../../../apps/todos-native/exact3/connected/native-account/stage.mjs'
import { selected } from '../native-kit/cohort.mjs'
import {
  releaseApps as apps,
  digest,
  hash,
  iosNames,
  manifest
} from '../native-kit/exact3-payload.mjs'
import { stageCrm, stageNotes } from '../native-kit/exact3-stage.mjs'
import {
  cloudDeviceRoot,
  createBuildRoot,
  deviceEnvironment,
  deviceSections,
  stageInputs,
  verifyCompactStubs,
  withBuildMask
} from '../native-kit/exact3-work.mjs'
import { env, invoke } from '../native-kit/exact3.mjs'
import { runInfo, serializeReport } from './exact3-evidence.mjs'
import {
  command,
  exact,
  revision,
  versions,
  workspace
} from './exact3-mac-inputs.mjs'
import { checkIosProducts, checkIosReport } from './ios-evidence.mjs'
import {
  rehearsalSettings,
  verifyIosArchive,
  verifyWorkerPlans
} from './ios-rehearsal.mjs'
import { cloudContext, includeIos } from './xcode-cloud.mjs'

const icon = (product, root) =>
  product === 'crm'
    ? join(root, 'crm.png')
    : join(workspace, 'apps', product + '-native', 'assets', product + '.png')
const worker = (root, ...args) =>
  JSON.parse(
    execFileSync(
      'python3',
      ['-I', '-B', join(import.meta.dirname, 'ios-worker.py'), root, ...args],
      { env, encoding: 'utf8' }
    )
  )

const preflight = (product, root) => {
  const source = join(root, 'source')
  if (product === 'todos')
    stageAppleDeployment(source, 'ios', rehearsalSettings)
  else if (product === 'crm') {
    stageCrm(source, 'ios')
    execFileSync(
      'xcrun',
      [
        '--sdk',
        'macosx',
        'swift',
        join(import.meta.dirname, 'package-icon.swift'),
        join(workspace, 'apps/crm/public/icons/icon-1024x1024.png'),
        icon(product, root)
      ],
      { env, stdio: 'inherit' }
    )
  } else stageNotes(source, 'ios')
  const inputs = stageInputs(source)
  // vx-bot/NOTE: Keep Exact reports and caches out of the release inventory.
  const probe = join(root, 'probe')
  cpSync(source, probe, { recursive: true })
  const { result: check } = invoke(probe, 'check', 'check', 'ios')
  assert(check.ok && check.errors === 0 && check.holes.length === 0)
  const plan = (...flags) =>
    invoke(
      probe,
      flags[0].slice(2),
      'build',
      'ios',
      '--sdk',
      'device',
      '--plan',
      ...flags
    ).result
  const device = plan('--unsigned')
  const direct = plan('--release', '--version', '1.0.0', '--build-number', '1')
  verifyWorkerPlans(product, device, direct)
  const privacy = join(root, 'PrivacyInfo.xcprivacy')
  writeFileSync(privacy, direct.privacy_manifest, { flag: 'wx' })
  writeFileSync(join(root, 'entitlements.plist'), direct.entitlements, {
    flag: 'wx'
  })
  const result = worker(root, product, 'preflight', icon(product, root))
  assert.equal(result.id, apps[product].id)
  assert.equal(result.name, iosNames[product])
  assert.match(result.source, /^[0-9a-f]{64}$/)
  assert.deepEqual(manifest(source), inputs)
  return {
    source: result.source,
    inputs: hash(JSON.stringify(inputs)),
    icon: digest(icon(product, root)),
    privacy: digest(privacy),
    plan: direct.plan_digest
  }
}

const hosted = () => {
  const commit = revision(workspace)
  assert(['arm64', 'x64'].includes(env.VX_IOS_HOST_ARCH))
  assert.equal(process.arch, env.VX_IOS_HOST_ARCH)
  assert.equal(env.GITHUB_ACTIONS, 'true')
  assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch')
  assert.equal(env.RUNNER_ENVIRONMENT, 'github-hosted')
  assert.equal(env.VX_TARGET, 'ios-device')
  assert.equal(env.VX_COMMIT, commit)
  assert.equal(workspace, realpathSync(join(env.GITHUB_WORKSPACE, 'frontend')))
  assert.equal(exact, realpathSync(join(env.GITHUB_WORKSPACE, 'exact3')))
  assert(env.RUNNER_NAME && env.GITHUB_OUTPUT && env.RUNNER_TEMP)
  const run = runInfo(env, env.VX_SLOT, commit)
  return { run, commit, runner: hash(env.RUNNER_NAME), buildId: randomUUID() }
}

const apple = () => {
  assert(includeIos(env))
  assert.equal(process.arch, 'arm64')
  assert.equal(env.ZERO_AR_DATE, '1')
  const action = cloudContext(env)
  assert.equal(action.commit, revision(workspace))
  assert.equal(workspace, realpathSync(env.CI_PRIMARY_REPOSITORY_PATH))
  const base = join(workspace, 'vx/tools/native/xcode-cloud/.pilot')
  assert.equal(exact, realpathSync(join(base, 'exact3')))
  return { action, commit: action.commit, base, compilations: {} }
}

const compile = (product, root, job) => {
  const child = job.action
    ? deviceEnvironment(
        env,
        root,
        command(
          'git',
          '-C',
          workspace,
          'show',
          '-s',
          '--format=%ct',
          job.commit
        ),
        product
      )
    : env
  const output = join(root, 'store-input')
  const receipt = JSON.parse(
    execFileSync(
      'python3',
      [
        '-B',
        join(exact, 'toolchain/mobile_worker.py'),
        'ios',
        join(root, 'source'),
        '--icon',
        icon(product, root),
        '--privacy',
        join(root, 'PrivacyInfo.xcprivacy'),
        '--version',
        '1.0.0',
        '--build-number',
        '1',
        '--out',
        output,
        '--rehearsal'
      ],
      {
        cwd: exact,
        env: child,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'inherit']
      }
    )
  )
  assert.equal(receipt.input, output)
  assert.equal(receipt.rehearsal, true)
  assert.equal(receipt.product, 'ios')
  assert.equal(receipt.expect, digest(join(output, 'input.json')))
  return { approval: receipt.expect, linkedPlan: receipt.plan }
}

const inspect = (
  product,
  root,
  { approval, linkedPlan },
  inputs,
  toolchain
) => {
  const meta = worker(root, product, 'inspect', approval)
  assert.equal(meta.compiler, toolchain.exact)
  assert.equal(meta.source, inputs.source)
  // vx-bot/NOTE: The worker selects native scroll views after the CLI hashes its classification plan.
  assert.equal(
    meta.plan,
    linkedPlan,
    'Archived plan differs from the Exact worker receipt'
  )
  assert.equal(meta.id, apps[product].id)
  const executable = meta.info.CFBundleExecutable
  assert.equal(meta.bundle, executable + '.app')
  const archive = join(root, 'store-input/App.xcarchive')
  const app = join(archive, 'Products/Applications', meta.bundle)
  verifyIosArchive(
    product,
    meta.info,
    product === 'crm' && !existsSync(join(app, 'ExactModules.json'))
      ? undefined
      : JSON.parse(readFileSync(join(app, 'ExactModules.json'), 'utf8'))
  )
  const symbols = hash(JSON.stringify(manifest(join(archive, 'dSYMs'))))
  const build = {
    id: meta.id,
    executable,
    uuid: meta.native.toUpperCase(),
    linkedPlan,
    toolchain,
    inputs,
    payload: manifest(app)
  }
  return { build, symbols, approval, digest: hash(JSON.stringify(build)) }
}

const sample = (product, root, inputs, job) => {
  const toolchain = {
    ...versions(),
    hostArch: process.arch,
    deviceSdk: command('xcrun', '--sdk', 'iphoneos', '--show-sdk-build-version')
  }
  if (job.action) job.compilations[product] = randomUUID()
  const receipt = withBuildMask(() => compile(product, root, job))
  const record = inspect(product, root, receipt, inputs, toolchain)
  if (job.action) {
    const executable = record.build.executable
    const path = join(
      root,
      'store-input/App.xcarchive/Products/Applications',
      executable + '.app',
      executable
    )
    const binary = readFileSync(path)
    const sections = deviceSections(
      binary,
      command('xcrun', 'otool', '-l', path)
    )
    if (product === 'notes') verifyCompactStubs(binary, sections)
    for (const section of sections)
      console.log('VX_IOS_SECTION', product, JSON.stringify(section))
  }
  assert.equal(revision(workspace), job.commit)
  assert.equal(revision(exact), toolchain.exact)
  return record
}

// vx-bot/NOTE: Publish one receipt only after all selected products have passed inspection.
const save = (job, products) => {
  const data = { kind: 'unsigned-ios-pilots', distributable: false, products }
  if (job.action) {
    checkIosProducts(products, selected(env))
    const { action, compilations } = job
    writeFileSync(
      join(job.base, 'ios.json'),
      serializeReport({ action, compilations, ...data }),
      { flag: 'wx', mode: 0o600 }
    )
    return
  }
  const report = { ...job, ...data }
  checkIosReport(report, job.commit, job.run.slot, env)
  const body = serializeReport(report)
  const name = 'ios-' + job.run.slot + '.json'
  writeFileSync(join(env.RUNNER_TEMP, name), body, { flag: 'wx', mode: 0o600 })
  appendFileSync(env.GITHUB_OUTPUT, 'report=' + JSON.stringify(report) + '\n')
  console.log(name, 'SHA-256', hash(body))
}

const mode = process.argv[2]
assert(
  process.argv.length === 3 &&
    ['preflight', 'archive', 'xcode-cloud'].includes(mode)
)
assert.equal(process.platform, 'darwin')
const compiler = revision(exact)
const job =
  mode === 'xcode-cloud' ? apple() : mode === 'archive' ? hosted() : undefined
const products = {}
for (const product of selected(env)) {
  const root = job?.action
    ? cloudDeviceRoot(job.base, product)
    : createBuildRoot(product)
  try {
    const inputs = preflight(product, root)
    assert.equal(revision(exact), compiler)
    if (job) products[product] = sample(product, root, inputs, job)
    else
      console.log(
        JSON.stringify({
          kind: 'ios-worker-preflight',
          product,
          compiler,
          inputs,
          direct: 'blocked',
          compiled: false,
          distributable: false
        })
      )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}
if (job) save(job, products)
