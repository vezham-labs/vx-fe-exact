import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { verify } from './simulator.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const read = path => readFileSync(path, 'utf8')
const json = path => JSON.parse(read(path))
const run = (cmd, ...args) =>
  execFileSync(cmd, args, { cwd: root, encoding: 'utf8' }).trim()
const gh = path => JSON.parse(run('gh', 'api', 'repos/{owner}/{repo}/' + path))
const pins = json(join(root, 'vx/tools/native/ios-projects.json'))

export const product = project => {
  assert(
    /^[a-z][a-z0-9-]*-native$/.test(project) && Object.hasOwn(pins, project),
    'Unknown native project'
  )
  const dir = join(root, 'apps', project)
  const { id, app } = json(join(dir, 'app.json'))
  assert.equal(id, app.id)
  assert.equal(json(join(dir, 'package.json')).name, project)
  const exact = read(join(dir, 'exact.mjs')).match(
    /^const commit = "([a-f0-9]{40})";/m
  )?.[1]
  assert.match(exact, /^[a-f0-9]{40}$/)
  assert.equal(exact, pins[project].exact, 'Unapproved Exact revision')
  return { project, exact, bundle: id }
}

export const checkResult = (report, source) => {
  for (const field of ['project', 'commit', 'exact', 'bundle'])
    assert.equal(
      report[field],
      source[field],
      'Simulator result does not match ' + field
    )
  assert.match(
    report.run || '',
    /^[1-9]\d*$/,
    'Need a passing GitHub simulator artifact. A local rehearsal cannot be promoted.'
  )
  assert.match(report.attempt || '', /^[1-9]\d*$/)
  assert.match(report.runtime, /^com\.apple\.CoreSimulator\.SimRuntime\.iOS-/)
  assert.equal(report.target, 'aarch64-apple-ios-sim')
  assert.equal(report.arch, 'arm64')
  assert.match(
    report.deviceType,
    /^com\.apple\.CoreSimulator\.SimDeviceType\.iPhone-/
  )
  assert.match(report.fingerprint, /^[a-f0-9]{64}$/)
  assert(
    report.assertions > 0 &&
      report.steps >= report.assertions &&
      report.test &&
      Date.parse(report.passedAt),
    'Missing simulator results'
  )
}

export const artifactName = (project, attempt, fingerprint) =>
  project + '-simulator-' + attempt + '-' + fingerprint
export const checkRun = (report, build, artifacts, repo, workflow) => {
  assert.equal(build.repository.full_name, repo)
  assert.equal(build.path, workflow)
  assert.equal(build.head_branch, 'timeline')
  assert.equal(build.event, 'workflow_dispatch')
  assert.equal(build.head_sha, report.commit)
  assert.equal(build.conclusion, 'success')
  assert.equal(String(build.run_attempt), report.attempt)
  assert(
    artifacts.some(
      a =>
        a.name ===
          artifactName(report.project, report.attempt, report.fingerprint) &&
        !a.expired
    ),
    'Missing or expired simulator artifact'
  )
}

const validate = () => {
  const {
    GITHUB_REF,
    GITHUB_SHA,
    GITHUB_REPOSITORY,
    GITHUB_WORKFLOW_REF,
    VX_PROJECT,
    VX_EXPECTED_SHA,
    VX_RESULT,
    GITHUB_OUTPUT
  } = process.env
  assert.equal(
    GITHUB_REF,
    'refs/heads/timeline',
    'Use the trusted timeline branch'
  )
  assert.equal(run('git', 'rev-parse', 'HEAD'), GITHUB_SHA)
  if (VX_EXPECTED_SHA)
    assert.equal(
      GITHUB_SHA,
      VX_EXPECTED_SHA,
      'Branch moved. Retest the new revision.'
    )
  const source = { ...product(VX_PROJECT), commit: GITHUB_SHA }
  if (VX_RESULT) {
    const report = JSON.parse(VX_RESULT)
    checkResult(report, source)
    const path = 'actions/runs/' + report.run
    const workflow = GITHUB_WORKFLOW_REF.slice(
      GITHUB_REPOSITORY.length + 1
    ).split('@')[0]
    checkRun(
      report,
      gh(path),
      gh(path + '/artifacts').artifacts,
      GITHUB_REPOSITORY,
      workflow
    )
    console.log(
      'Review the second Mac result before approving TestFlight',
      report.run,
      report.runtime,
      report.fingerprint
    )
  }
  appendFileSync(
    GITHUB_OUTPUT,
    'exact=' + source.exact + '\nproject=' + source.project + '\n'
  )
}

const main = async command => {
  if (command === 'validate') return validate()
  const project = basename(process.cwd())
  const source = {
    ...product(project),
    commit: run('git', 'rev-parse', 'HEAD')
  }
  if (command === 'test') {
    assert(
      process.env.VX_IOS_KIT,
      'Set VX_IOS_KIT to the extracted simulator directory'
    )
    const directory = resolve(process.env.VX_IOS_KIT)
    const build = json(join(directory, 'build.json'))
    for (const field of Object.keys(source))
      assert.equal(build[field], source[field], 'Different ' + field)
    return verify(directory)
  }
  assert(['simulator', 'testflight'].includes(command))
  const args = [
    'workflow',
    'run',
    'native-ios.yml',
    '--ref',
    'timeline',
    '-f',
    'project=' + project,
    '-f',
    'commit=' + source.commit
  ]
  if (command === 'testflight') {
    assert(
      process.env.VX_IOS_RESULT,
      'Set VX_IOS_RESULT to the second Mac’s passed.json'
    )
    const report = json(process.env.VX_IOS_RESULT)
    checkResult(report, source)
    args.push('-f', 'simulator_result=' + JSON.stringify(report))
  }
  assert(
    !run('git', 'status', '--porcelain'),
    'Commit your changes before requesting a build'
  )
  assert.equal(
    gh('branches/timeline').commit.sha,
    source.commit,
    'Local HEAD is not published on timeline. No workflow was dispatched.'
  )
  execFileSync('gh', args, { cwd: root, stdio: 'inherit' })
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  await main(process.argv[2])
