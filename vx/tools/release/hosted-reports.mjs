import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

import { pilots, selected } from '../native-kit/cohort.mjs'
import { hash } from '../native-kit/exact3-payload.mjs'
import { compareAndroid } from './exact3-android-evidence.mjs'
import { compare, serializeReport } from './exact3-evidence.mjs'
import { compareIos } from './ios-evidence.mjs'
import { webProducts } from './pilot-sample.mjs'
import { readReportZip } from './read-report-zip.mjs'
import { compareWeb } from './web-evidence.mjs'

const repo = 'vezham-labs/vx-fe-exact'
const slots = ['first', 'second']

const workflows = {
  web: 'pilot-compare',
  macos: 'exact3-mac-compare',
  ios: 'exact3-ios-rehearsal',
  android: 'exact3-android-compare'
}
const request = path =>
  execFileSync(
    'gh',
    [
      'api',
      '--hostname',
      'github.com',
      'repos/' +
        repo +
        '/' +
        (path.startsWith('check-runs/') ? path : 'actions/' + path)
    ],
    {
      maxBuffer: (path.endsWith('/logs') ? 24 : 8) * 1024 * 1024,
      timeout: 60000
    }
  )

// vx-bot/NOTE: Only trusted code in this checkout interprets reports. Never run
// a file from Actions or use an archive member as an output path.
export const readReports = (bytes, names) => {
  const data = readReportZip(bytes)
  assert.deepEqual(
    Object.keys(data).sort(),
    [...names].sort(),
    'Unexpected report files'
  )
  return names.map(name => {
    const raw = Buffer.from(data[name], 'base64')
    const report = JSON.parse(raw)
    assert(
      raw.equals(Buffer.from(serializeReport(report))),
      'Unexpected JSON encoding'
    )
    return report
  })
}

// vx-bot/NOTE: The comparison job cannot stand in for the job that built the app.
// Accept only the filename and digest lines emitted by the mobile workers.
export const verifySampleLog = (log, reports) => {
  const pending = new Set(
    Array.from(reports, ([file, raw]) => file + ' SHA-256 ' + hash(raw))
  )
  const receipt =
    /^(?:[0-9T:.-]+Z )?((?:android|ios)-[a-z-]+\.json SHA-256 [a-f0-9]{64})$/gm
  for (const [, line] of log.matchAll(receipt))
    assert(pending.delete(line), 'Unexpected or duplicate mobile build receipt')
  assert.equal(pending.size, 0, 'Missing report digest in mobile sample log')
}

const layout = (platform, slot, products) => {
  if (platform === 'web')
    return [['pilot-web-' + slot, ['pilot-web-' + slot + '.json']]]
  if (platform === 'ios')
    return [['ios-rehearsal-' + slot, ['ios-' + slot + '.json']]]
  if (platform === 'android')
    return [
      [
        'android-' + slot,
        products.map(p => 'android-' + slot + '-' + p + '.json')
      ]
    ]
  return products.map(p => [
    'exact3-mac-' + p + '-' + slot,
    ['exact3-' + (p === 'notes' ? 'notes-' : '') + slot + '.json']
  ])
}

const id = n => {
  assert(Number.isSafeInteger(n) && n > 0, 'Invalid GitHub ID')
  return String(n)
}

// vx-bot/NOTE: GitHub may attach checks from other workflows on this SHA.
const failedRelease = '🧾 Release Summary (❌ Release Failed)'
const checkSummary = (job, suite, json) => {
  if (job.name === failedRelease) assert.equal(job.conclusion, 'failure')
  else {
    assert.equal(job.name, '🧾 QA Summary (🎉 All checks passed)')
    assert.equal(job.conclusion, 'success')
  }
  assert.equal(job.head_branch, 'timeline')
  assert.equal(job.html_url, 'https://github.com/' + repo + '/runs/' + job.id)
  assert.equal(
    job.check_run_url,
    'https://api.github.com/repos/' + repo + '/check-runs/' + job.id
  )
  assert.deepEqual(job.steps, [])
  assert.deepEqual(job.labels, [])
  for (const key of [
    'runner_name',
    'runner_id',
    'runner_group_name',
    'runner_group_id'
  ])
    assert.equal(job[key], null)
  assert(Number.isFinite(Date.parse(job.started_at)))
  assert.equal(job.started_at, job.completed_at)
  const check = json('check-runs/' + id(job.id))
  assert.equal(id(check.check_suite.id), id(suite))
  assert.equal(check.app.slug, 'github-actions')
  assert.equal(check.details_url, job.html_url)
  assert.equal(check.output.title, job.name)
  for (const field of [
    'id',
    'name',
    'status',
    'conclusion',
    'head_sha',
    'started_at',
    'completed_at'
  ])
    assert.equal(check[field], job[field])
}

const checkJobs = (jobs, count, { run, attempt, commit, suite, json }) => {
  assert.equal(count, jobs.length)
  assert.equal(new Set(jobs.map(j => id(j.id))).size, count)
  const qaSummaries = []
  const failedReleaseChecks = []
  for (const job of jobs) {
    assert.equal(id(job.run_id), run)
    assert.equal(id(job.run_attempt), attempt)
    assert.equal(job.head_sha, commit)
    assert.equal(job.status, 'completed')
    if (job.runner_id !== null) {
      assert.equal(job.conclusion, 'success')
      continue
    }
    checkSummary(job, suite, json)
    if (job.name === failedRelease)
      failedReleaseChecks.push({
        id: job.id,
        url: job.html_url,
        conclusion: job.conclusion,
        completedAt: job.completed_at
      })
    else qaSummaries.push(job.id)
  }
  const workers = jobs.filter(job => job.runner_id !== null)
  assert.deepEqual(workers.map(j => j.name).sort(), [
    'compare',
    'first / sample',
    'second / sample'
  ])
  assert.equal(new Set(workers.map(j => id(j.runner_id))).size, 3)
  assert.equal(new Set(workers.map(j => j.runner_name)).size, 3)
  for (const worker of workers) assert(worker.runner_name)
  return {
    comparison: workers.find(j => j.name === 'compare'),
    qaSummaries,
    failedReleaseChecks
  }
}

const download = (api, artifacts, name, { run, commit, repositoryId }) => {
  const matches = artifacts.filter(a => a.name === name)
  assert.equal(matches.length, 1, 'Expected one ' + name)
  const [archive] = matches
  assert.equal(archive.expired, false, 'Expired report archive ' + name)
  const source = archive.workflow_run
  assert.equal(id(source.id), run)
  assert.equal(id(source.repository_id), repositoryId)
  assert.equal(id(source.head_repository_id), repositoryId)
  assert.equal(source.head_branch, 'timeline')
  assert.equal(source.head_sha, commit)
  const bytes = api('artifacts/' + id(archive.id) + '/zip')
  assert.equal(
    'sha256:' + hash(bytes),
    archive.digest,
    'Archive digest mismatch'
  )
  return { archive, bytes }
}

const verifyPair = (platform, commit, pair, log, scope) => {
  const products = selected(scope)
  const digests = {}
  if (platform === 'web') {
    digests.web = compareWeb(commit, ...pair)
    assert(log.includes('Normalized build SHA-256 ' + digests.web))
  } else if (platform === 'ios') {
    Object.assign(digests, compareIos(commit, pair))
    const lines = log
      .split(/\r?\n/)
      .map(line => line.replace(/^[0-9T:.-]+Z /, ''))
    assert.deepEqual(
      lines.filter(line => line.startsWith('Matched unsigned iOS ')).sort(),
      products
        .map(product =>
          ['Matched unsigned iOS', product, commit, digests[product]].join(' ')
        )
        .sort(),
      'Expected exactly one iOS comparison for each pilot'
    )
  } else if (platform === 'android') {
    Object.assign(digests, compareAndroid(commit, pair, undefined, scope))
    for (const p of products) assert(log.includes(p + ' ' + digests[p]))
  } else {
    for (const p of products) {
      digests[p] = compare(p, commit, pair[0][p], pair[1][p])
      assert(log.includes('Build SHA-256 ' + digests[p]))
    }
  }
  return digests
}

export const collectReports = (
  { platform, run, attempt, commit, blockedOut, stable },
  api = request
) => {
  assert(
    Object.hasOwn(workflows, platform),
    'Select web, macos, ios or android'
  )
  for (const value of [run, attempt]) assert.match(value, /^[1-9]\d*$/)
  assert.match(commit, /^[a-f0-9]{40}$/)
  const base = 'runs/' + run
  const json = path => JSON.parse(api(path))
  const check = info => {
    assert.equal(id(info.id), run)
    assert.equal(info.repository.full_name, repo)
    assert.equal(info.head_repository.full_name, repo)
    assert.equal(info.head_branch, 'timeline')
    assert.equal(info.head_sha, commit)
    assert.equal(info.path, '.github/workflows/' + workflows[platform] + '.yml')
    assert.equal(info.event, 'workflow_dispatch')
    assert.equal(
      info.status,
      'completed',
      'Run ' +
        run +
        ' is ' +
        info.status +
        '. Wait for the comparison to finish.'
    )
    assert.equal(
      info.conclusion,
      'success',
      'Comparison did not pass. See ' +
        'https://github.com/' +
        repo +
        '/actions/runs/' +
        run
    )
    assert.equal(
      id(info.run_attempt),
      attempt,
      'The requested attempt is no longer current'
    )
    assert.equal(id(info.head_repository.id), id(info.repository.id))
    return id(info.repository.id)
  }
  const info = json(base)
  const repositoryId = check(info)
  const jobsPath = base + '/attempts/' + attempt + '/jobs'
  const listing = json(jobsPath)
  const { jobs, total_count: count } = listing
  const { comparison, qaSummaries, failedReleaseChecks } = checkJobs(
    jobs,
    count,
    {
      run,
      attempt,
      commit,
      suite: info.check_suite_id,
      json
    }
  )
  const log = api('jobs/' + comparison.id + '/logs').toString()
  const scope = { VX_STABLE_COHORT: stable }
  const products = platform === 'android' ? selected(scope) : pilots
  const batch = json(base + '/artifacts?per_page=100')
  assert.equal(
    batch.total_count,
    batch.artifacts.length,
    'Incomplete artifact listing'
  )
  const files = new Map()
  const archives = []
  const pair = slots.map(slot => {
    const job = jobs.find(j => j.name === slot + ' / sample')
    const reports = []
    for (const [prefix, names] of layout(platform, slot, products)) {
      const name = [prefix, attempt, commit].join('-')
      const { archive, bytes } = download(api, batch.artifacts, name, {
        run,
        commit,
        repositoryId
      })
      const rows = readReports(bytes, names)
      for (const [i, report] of rows.entries()) {
        assert.deepEqual(report.run, {
          repository: repo,
          id: run,
          attempt,
          slot
        })
        assert.equal(report.commit, commit)
        if (platform === 'android' || platform === 'ios')
          assert.equal(report.runner, hash(job.runner_name))
        const raw = serializeReport(report)
        assert(
          log.includes(
            slot +
              (platform === 'android' ? ' ' + products[i] : '') +
              (platform === 'macos' ? ' JSON' : ' report') +
              ' SHA-256 ' +
              hash(raw)
          ),
          'Missing report digest in comparison log'
        )
        files.set(names[i], raw)
        reports.push(report)
      }
      if (platform === 'android' || platform === 'ios')
        verifySampleLog(
          api('jobs/' + job.id + '/logs').toString(),
          names.map(file => [file, files.get(file)])
        )
      archives.push({
        id: archive.id,
        name,
        sha256: hash(bytes),
        job: job.id,
        runner: job.runner_name
      })
    }
    return platform === 'web' || platform === 'ios'
      ? reports[0]
      : Object.fromEntries(products.map((name, i) => [name, reports[i]]))
  })
  const digests = verifyPair(platform, commit, pair, log, scope)
  // vx-bot/NOTE: Checks can arrive even after a successful run has ended.
  assert.deepEqual(
    json(jobsPath),
    listing,
    'GitHub jobs changed during verification'
  )
  const latest = json(base)
  assert.equal(check(latest), repositoryId)
  assert.equal(latest.check_suite_id, info.check_suite_id)
  const summary = {
    workflow: workflows[platform] + '.yml',
    repository: repo,
    platform,
    run,
    attempt,
    commit,
    comparison: comparison.id,
    ...(qaSummaries.length ? { qaSummaries } : {}),
    archives,
    digests,
    reports: Object.fromEntries(
      [...files].map(([name, raw]) => [name, hash(raw)])
    )
  }
  if (failedReleaseChecks.length) {
    if (blockedOut)
      writeReports(blockedOut, files, 'blocked-comparison.json', {
        status: 'blocked',
        failedReleaseChecks,
        comparison: summary
      })
    throw new Error(
      'Builds match but release verification is blocked by ' +
        failedReleaseChecks.map(check => check.url).join(', ')
    )
  }
  return { files, summary }
}

// vx-bot/NOTE: A clean local scan can still describe a different site.
// Match every state to both verified hosted payloads before writing anything.
export const withBrowserChecks = ({ files, summary }, scan) => {
  assert.equal(summary.platform, 'web', 'Browser checks require web reports')
  const builds = slots.map(slot => {
    const name = 'pilot-web-' + slot + '.json'
    const raw = files.get(name)
    assert.equal(hash(raw), summary.reports[name])
    return JSON.parse(raw).products
  })
  const states = {
    todos: ['empty', 'open', 'complete'],
    notes: ['empty', 'edit', 'read'],
    crm: ['directory', 'empty search', 'detail', 'conflict', 'Spanish conflict']
  }
  const pending = new Set()
  for (const product of webProducts) {
    for (const width of [320, 1366])
      for (const scheme of ['light', 'dark'])
        for (const state of [...states[product], 'offline page'])
          pending.add(JSON.stringify([product, width, scheme, state]))
  }
  for (const version of [scan.chromium, scan.axe])
    assert.match(version, /^\d+(?:\.\d+)+$/)
  let incomplete = 0
  for (const row of scan.results) {
    const { product, width, colorScheme, state } = row
    assert(
      pending.delete(JSON.stringify([product, width, colorScheme, state])),
      'Unexpected or repeated browser state'
    )
    for (const build of builds)
      assert.equal(
        row.digest,
        build[product].normalized,
        product + ' browser payload differs from hosted build'
      )
    assert(Number.isSafeInteger(row.passed) && row.passed > 0)
    assert.equal(row.overflow, 0)
    assert.deepEqual(row.violations, [])
    assert(Array.isArray(row.incomplete))
    incomplete += row.incomplete.length
  }
  assert.equal(pending.size, 0, 'Missing browser states')
  const name = 'local-accessibility.json'
  const raw = serializeReport(scan)
  return {
    files: new Map([...files, [name, raw]]),
    summary: {
      ...summary,
      localAccessibility: { states: scan.results.length, incomplete },
      reports: { ...summary.reports, [name]: hash(raw) }
    }
  }
}

export const saveReports = (out, { files, summary }) =>
  writeReports(out, files, 'verification.json', summary)

const writeReports = (out, files, filename, summary) => {
  assert(isAbsolute(out), 'Choose a new absolute report directory')
  mkdirSync(out, { mode: 0o700 })
  try {
    for (const [name, raw] of files)
      writeFileSync(join(out, name), raw, { flag: 'wx', mode: 0o600 })
    writeFileSync(join(out, filename), serializeReport(summary), {
      flag: 'wx',
      mode: 0o600
    })
  } catch (error) {
    rmSync(out, { recursive: true, force: true })
    throw error
  }
}

if (import.meta.main) {
  const {
    VX_RELEASE_PLATFORM: platform,
    VX_RELEASE_RUN: run,
    VX_RELEASE_ATTEMPT: attempt,
    VX_RELEASE_COMMIT: commit,
    VX_RELEASE_REPORTS: out
  } = process.env
  assert(
    out && isAbsolute(out),
    'Set VX_RELEASE_REPORTS to a new absolute directory'
  )
  const mode = process.env.VX_RELEASE_CHECK_WEB
  assert(
    mode === undefined || (mode === '1' && platform === 'web'),
    'Use VX_RELEASE_CHECK_WEB=1 with the web comparison only'
  )
  const scan =
    mode &&
    JSON.parse(
      execFileSync(
        process.execPath,
        [join(import.meta.dirname, 'web-accessibility.mjs')],
        {
          encoding: 'utf8',
          timeout: 180000,
          stdio: ['ignore', 'pipe', 'inherit']
        }
      )
    )
  const hosted = collectReports({
    platform,
    run,
    attempt,
    commit,
    stable: platform === 'android' ? process.env.VX_STABLE_COHORT : undefined,
    blockedOut: out
  })
  const result = mode ? withBrowserChecks(hosted, scan) : hosted
  saveReports(out, result)
  if (mode)
    console.log('Local accessibility', result.summary.localAccessibility)
  console.log(
    'Verified',
    platform,
    commit,
    'run',
    run,
    'attempt',
    attempt,
    result.summary.digests
  )
}
