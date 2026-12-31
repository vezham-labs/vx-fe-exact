import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

import { selected } from '../native-kit/cohort.mjs'
import { nativeCli, revision } from '../native-kit/exact3-runtime.mjs'
import { serializeReport } from './exact3-evidence.mjs'
import { collectReports, saveReports } from './hosted-reports.mjs'
import { checkCloud, decodeLog } from './xcode-cloud.mjs'

const repository = 'vezham-labs/vx-fe-exact'
const reference = value => {
  assert.match(value, /^[1-9]\d*\.[1-9]\d*$/, 'Expected run.attempt')
  const [run, attempt] = value.split('.')
  return { run, attempt }
}
const checkQa = (qa, commit, lookup) => {
  const result = lookup(qa.run)
  assert.equal(result.repository.full_name, repository)
  assert.equal(result.head_repository.full_name, repository)
  assert.equal(result.head_branch, 'timeline')
  assert.equal(result.head_sha, commit)
  assert.equal(result.path, '.github/workflows/qa.yml')
  assert.equal(String(result.id), qa.run)
  assert.equal(String(result.run_attempt), qa.attempt)
  assert.equal(result.status, 'completed')
  assert.equal(result.conclusion, 'success')
}
const lookupRun = run =>
  JSON.parse(
    execFileSync(
      'gh',
      [
        'api',
        '--hostname',
        'github.com',
        'repos/' + repository + '/actions/runs/' + run
      ],
      { encoding: 'utf8' }
    )
  )

const apple = (env, commit) => {
  const pair = [env.VX_XCODE_FIRST_LOG, env.VX_XCODE_SECOND_LOG].map(file =>
    decodeLog(readFileSync(file, 'utf8'))
  )
  return checkCloud(
    { ...env, VX_REVIEWED_COMMIT: commit, VX_XCODE_INCLUDE_IOS: '1' },
    pair
  )
}

// vx-bot/NOTE: Re-fetch original provider evidence. Never accept a user-edited verification.json as proof.
export const verifyCandidate = (
  env,
  { lookup = lookupRun, collect = collectReports, cloud = apple } = {}
) => {
  const commit = env.VX_RELEASE_COMMIT
  assert.match(commit, /^[0-9a-f]{40}$/)
  const qa = reference(env.VX_RC_QA)
  const useCloud = env.VX_RC_APPLE === 'xcode-cloud'
  if (env.VX_STABLE_COHORT)
    assert(useCloud, 'Use Xcode Cloud for stable comparisons')
  assert(
    useCloud || env.VX_RC_APPLE === 'github',
    'Select github or xcode-cloud for Apple'
  )
  if (useCloud)
    assert(!env.VX_RC_MACOS && !env.VX_RC_IOS, 'Choose one Apple provider')
  const refs = new Set([qa.run])
  const platforms = useCloud
    ? ['web', 'android']
    : ['web', 'android', 'macos', 'ios']
  const jobs = platforms.map(platform => {
    const job = reference(env['VX_RC_' + platform.toUpperCase()])
    assert(!refs.has(job.run), 'Duplicate run')
    refs.add(job.run)
    return {
      commit,
      platform,
      ...job,
      ...(platform === 'android' && env.VX_STABLE_COHORT
        ? { stable: env.VX_STABLE_COHORT }
        : {})
    }
  })
  checkQa(qa, commit, lookup)
  const receipts = []
  const builds = {}
  for (const job of jobs) {
    const evidence = collect(job)
    for (const field of ['commit', 'platform', 'run', 'attempt'])
      assert.equal(evidence.summary[field], job[field])
    const { platform, run, attempt } = job
    builds[platform] = {
      provider: 'github',
      run,
      attempt,
      digests: evidence.summary.digests
    }
    receipts.push(evidence)
  }
  let appleReport
  if (useCloud) {
    appleReport = cloud(env, commit)
    assert.equal(appleReport.commit, commit)
    const { provider, build, digests, iosDigests } = appleReport
    assert.equal(provider, 'xcode-cloud')
    builds.macos = { provider, build, digests }
    builds.ios = { provider, build, digests: iosDigests }
  }
  for (const [name, { digests }] of Object.entries(builds)) {
    assert.deepEqual(
      Object.keys(digests).sort(),
      name === 'web' ? ['web'] : selected(env).toSorted()
    )
    for (const hash of Object.values(digests))
      assert.match(hash, /^[a-f0-9]{64}$/)
  }
  checkQa(qa, commit, lookup)
  return {
    receipts,
    appleReport,
    summary: {
      schema: 1,
      kind: 'unsigned-comparison',
      repository,
      commit,
      exact: revision,
      cli: nativeCli,
      qa,
      builds
    }
  }
}

if (import.meta.main) {
  const out = process.env.VX_RELEASE_REPORTS
  assert(isAbsolute(out), 'Use a new absolute evidence directory')
  const head = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8'
  }).trim()
  assert.equal(
    head,
    process.env.VX_RELEASE_COMMIT,
    'Review from the candidate checkout'
  )
  const { summary, receipts, appleReport } = verifyCandidate(process.env)
  mkdirSync(out, { mode: 0o700 })
  for (const evidence of receipts)
    saveReports(join(out, evidence.summary.platform), evidence)
  const save = (name, report) =>
    writeFileSync(join(out, name), serializeReport(report), {
      mode: 0o600,
      flag: 'wx'
    })
  if (appleReport) save('xcode-cloud.json', appleReport)
  save('comparison.json', summary)
  console.log('Verified four unsigned platform comparisons at', head)
}
