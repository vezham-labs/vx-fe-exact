import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { exact, inputs, port } from './connected-mobile.mjs'

const repo = 'vezham-labs/vx-fe-exact'
const api = route =>
  execFileSync('gh', ['api', 'repos/' + repo + '/actions/' + route], {
    maxBuffer: 350 * 1024 * 1024,
    timeout: 900000
  })
const json = route => JSON.parse(api(route))
const hash = b => createHash('sha256').update(b).digest('hex')
const lab = 'apps-internals/native-go/tools/lab'
const root = resolve(import.meta.dirname, '../../..')

export const copyConnectedRunner = dir => {
  for (const folder of ['vx/tools/native', lab])
    mkdirSync(join(dir, folder), { recursive: true })
  for (const name of [
    'connected-check',
    'connected-lab',
    'connected-scenarios',
    'connected-driver',
    'connected-workspaces',
    'workspace-fixture'
  ])
    copyFileSync(
      join(import.meta.dirname, name + '.mjs'),
      join(dir, 'vx/tools/native', name + '.mjs')
    )
  for (const name of ['apple', 'jobs', 'link', 'ticket', 'probe', 'duo'])
    copyFileSync(join(root, lab, name + '.mjs'), join(dir, lab, name + '.mjs'))
}

export const checkRun = (info, run, commit) => {
  assert.match(run, /^[1-9]\d*$/)
  assert.match(commit, /^[0-9a-f]{40}$/)
  assert.equal(String(info.id), run)
  assert.equal(info.repository.full_name, repo)
  assert.equal(info.head_repository.full_name, repo)
  assert.equal(info.path, '.github/workflows/native-connected.yml')
  assert.equal(info.head_branch, 'timeline')
  assert.equal(info.head_sha, commit)
  assert(['workflow_dispatch', 'workflow_call'].includes(info.event))
  assert.equal(info.conclusion, 'success')
  assert(Number.isSafeInteger(info.run_attempt) && info.run_attempt > 0)
  return String(info.run_attempt)
}

export const checkBuild = (request, build, payload) => {
  assert.equal(build.sha256, hash(payload))
  return checkMetadata(request, build)
}
export const checkMetadata = (
  { product, platform, commit, run, attempt },
  build
) => {
  const { bundle, sourceHash } = inputs(product, platform)
  const file = product + (platform === 'ios' ? '.zip' : '.apk')
  const { sha256 } = build
  assert.match(sha256, /^[0-9a-f]{64}$/)
  assert.deepEqual(build, {
    product,
    platform,
    commit,
    exact,
    run,
    attempt,
    bundle,
    sourceHash,
    sha256,
    file,
    port
  })
  return build
}

const readArchive = (scratch, data, file) => {
  const cwd = mkdtempSync(join(scratch, 'payload-'))
  writeFileSync(join(cwd, 'build.zip'), data, { flag: 'wx' })
  const names = execFileSync('/usr/bin/unzip', ['-Z1', 'build.zip'], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 4096
  })
    .trimEnd()
    .split(/\r?\n/)
    .sort()
  assert.deepEqual(names, ['build.json', file].sort())
  const extract = (item, maxBuffer) =>
    execFileSync('/usr/bin/unzip', ['-p', 'build.zip', item], {
      cwd,
      maxBuffer
    })
  return {
    build: JSON.parse(extract('build.json', 8192)),
    payload: extract(file, 350 * 1024 * 1024)
  }
}

export const verifiedArchive = (
  { id, digest, size_in_bytes: size },
  cache,
  download = api
) => {
  assert(Number.isSafeInteger(id) && id > 0)
  assert(Number.isSafeInteger(size) && size > 0 && size <= 350 * 1024 * 1024)
  assert.match(digest, /^sha256:[a-f0-9]{64}$/)
  const file = cache && join(cache, id + '.zip')
  const cached = file && existsSync(file)
  if (cached) {
    const stat = lstatSync(file)
    assert(stat.isFile() && stat.size === size, 'Invalid cached archive')
  }
  const bytes = cached
    ? readFileSync(file)
    : download('artifacts/' + id + '/zip')
  assert.equal(bytes.length, size, 'Incomplete archive')
  assert.equal('sha256:' + hash(bytes), digest, 'Archive digest mismatch')
  if (file && !cached) {
    mkdirSync(cache, { recursive: true, mode: 0o700 })
    writeFileSync(file, bytes, { flag: 'wx', mode: 0o600 })
  }
  return bytes
}

// vx-bot/NOTE: Extract only these two regular files. The service and simulator drivers stay outside GitHub.
const collect = ({ run, commit, dir, binary, checkout, cache }) => {
  assert.match(run, /^[1-9]\d*$/)
  const attempt = checkRun(json('runs/' + run), run, commit)
  const { artifacts } = json('runs/' + run + '/artifacts?per_page=100')
  const plan = {
    run,
    commit,
    attempt,
    exact,
    port,
    builds: [],
    service: hash(readFileSync(binary))
  }
  mkdirSync(dir, { mode: 0o700 })
  const scratch = mkdtempSync(join(tmpdir(), 'vx-collect-'))
  try {
    for (const platform of ['ios', 'android'])
      for (const product of ['todos', 'reminders']) {
        const name = ['connected', product, platform, attempt, commit].join('-')
        const found = artifacts.filter(a => a.name === name && !a.expired)
        assert.equal(found.length, 1, 'Missing or duplicate ' + name)
        const [artifact] = found
        assert.equal(artifact.workflow_run.head_sha, commit)
        assert.equal(String(artifact.workflow_run.id), run)
        const data = verifiedArchive(artifact, cache)
        const file = product + (platform === 'ios' ? '.zip' : '.apk')
        const { build, payload } = readArchive(scratch, data, file)
        checkBuild({ product, platform, commit, run, attempt }, build, payload)
        mkdirSync(join(dir, platform), { recursive: true })
        writeFileSync(join(dir, platform, file), payload, { flag: 'wx' })
        plan.builds.push({
          ...build,
          artifact: artifact.id,
          digest: artifact.digest
        })
        console.log('Verified', platform, product, build.sha256)
      }
    assert(lstatSync(binary).isFile())
    copyFileSync(binary, join(dir, 'connected-go'))
    assert.equal(hash(readFileSync(join(dir, 'connected-go'))), plan.service)
    copyConnectedRunner(dir)
    const source = join(checkout, 'scripts/duo/hinge_helper.m')
    assert.equal(
      execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], {
        encoding: 'utf8'
      }).trim(),
      exact
    )
    copyFileSync(source, join(dir, lab, 'hinge_helper.m'))
    writeFileSync(join(dir, 'plan.json'), JSON.stringify(plan, null, 2) + '\n')
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  process.umask(0o077)
  const [run, commit, dir] = process.argv.slice(2)
  collect({
    run,
    commit,
    dir,
    binary: process.env.TODO_API_BIN,
    cache: process.env.VX_CONNECTED_ARCHIVES,
    checkout: process.env.EXACT
  })
}
