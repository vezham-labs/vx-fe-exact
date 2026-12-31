import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { hash } from '../native-kit/exact3-payload.mjs'
import { runInfo, serializeReport } from './exact3-evidence.mjs'
import {
  fromBuild,
  iosPair,
  repoRun,
  sampleReport,
  scratch
} from './exact3-mac-fixtures.mjs'
import {
  collectReports,
  readReports,
  saveReports,
  verifySampleLog,
  withBrowserChecks
} from './hosted-reports.mjs'

const zip = entries =>
  execFileSync(
    'python3',
    [
      '-I',
      '-c',
      `import io,json,stat,sys,zipfile
raw = io.BytesIO()
with zipfile.ZipFile(raw, 'w') as z:
    for name, text, link in json.load(sys.stdin):
        entry = zipfile.ZipInfo(name)
        if link:
            entry.external_attr = (stat.S_IFLNK | 0o777) << 16
        z.writestr(entry, text, compress_type=zipfile.ZIP_DEFLATED)
sys.stdout.buffer.write(raw.getvalue())`
    ],
    { input: JSON.stringify(entries), stdio: 'pipe' }
  )

const commit = repoRun.GITHUB_SHA
const run = repoRun.GITHUB_RUN_ID
const attempt = repoRun.GITHUB_RUN_ATTEMPT
const input = { platform: 'macos', commit, run, attempt }
const root = 'runs/' + run
const setup = (t, ios = false) => {
  const repo = { id: 95, full_name: repoRun.GITHUB_REPOSITORY }
  const active = {
    head_sha: commit,
    status: 'completed',
    conclusion: 'success',
    run_attempt: Number(attempt)
  }
  const metadata = {
    ...active,
    id: Number(run),
    path: ios
      ? '.github/workflows/exact3-ios-rehearsal.yml'
      : '.github/workflows/exact3-mac-compare.yml',
    event: 'workflow_dispatch',
    repository: repo,
    head_repository: repo,
    head_branch: 'timeline'
  }
  const jobs = ['first / sample', 'second / sample', 'compare'].map(
    (name, i) => ({
      ...active,
      run_id: Number(run),
      name,
      id: i + 10,
      runner_id: i + 20,
      runner_name: 'runner-' + i
    })
  )
  const artifacts = []
  const archives = {}
  const logs = []
  const samples = []
  const add = (slot, prefix, name, text) => {
    const bytes = zip([[name, text, false]])
    const id = artifacts.length + 1
    archives['artifacts/' + id + '/zip'] = bytes
    artifacts.push({
      id,
      name: [prefix, slot, attempt, commit].join('-'),
      expired: false,
      digest: 'sha256:' + hash(bytes),
      workflow_run: {
        id: Number(run),
        repository_id: repo.id,
        head_repository_id: repo.id,
        head_branch: 'timeline',
        head_sha: commit
      }
    })
  }
  if (ios) {
    for (const [i, report] of iosPair(t).entries()) {
      const { slot } = report.run
      const text = serializeReport(report)
      jobs[i].runner_name = slot
      add(slot, 'ios-rehearsal', 'ios-' + slot + '.json', text)
      logs.push(slot + ' report SHA-256 ' + hash(text))
      samples.push('ios-' + slot + '.json SHA-256 ' + hash(text))
      if (i === 0)
        for (const [product, record] of Object.entries(report.products))
          logs.push(
            ['Matched unsigned iOS', product, commit, record.digest].join(' ')
          )
    }
  } else {
    const samples = {
      todos: sampleReport(t, 'todos'),
      notes: sampleReport(t, 'notes')
    }
    for (const slot of ['first', 'second']) {
      for (const product of ['todos', 'notes']) {
        const report = {
          ...fromBuild(samples[product], slot),
          run: runInfo(repoRun, slot, commit)
        }
        const text = serializeReport(report)
        const name =
          'exact3-' + (product === 'todos' ? '' : 'notes-') + slot + '.json'

        add(slot, 'exact3-mac-' + product, name, text)
        logs.push(
          'Build SHA-256 ' + report.digest,
          slot + ' JSON SHA-256 ' + hash(text)
        )
      }
    }
  }
  const routes = {
    [root]: metadata,
    [root + '/attempts/' + attempt + '/jobs']: { total_count: 3, jobs },
    [root + '/artifacts?per_page=100']: {
      total_count: artifacts.length,
      artifacts
    }
  }
  const api = path => {
    if (path === 'jobs/12/logs') return Buffer.from(logs.join('\n'))
    if (ios && path === 'jobs/10/logs') return Buffer.from(samples[0])
    if (ios && path === 'jobs/11/logs') return Buffer.from(samples[1])
    if (archives[path]) return archives[path]
    assert(routes[path], 'Unexpected GitHub request')
    return Buffer.from(JSON.stringify(routes[path]))
  }
  return { api, metadata, artifacts, jobs, logs, samples }
}

test('Android requires both named digests from the producing job exactly once', () => {
  const reports = new Map([
    ['android-first-notes.json', 'notes'],
    ['android-first-todos.json', 'todos']
  ])
  const line = product =>
    '2026-12-29T18:19:09.9307167Z android-first-' +
    product +
    '.json SHA-256 ' +
    hash(product)
  const a = line('todos')
  const b = line('notes')
  const good = [a, 'Uploading the reports', b].join('\r\n')
  verifySampleLog(good, reports)
  for (const log of [
    a,
    b,
    good + '\n' + b,
    good.replace('first-', 'second-'),
    good.replace(hash('notes'), hash('todos')),
    good.replace(hash('notes'), hash('notes') + '0'),
    good.replace('Z android-', 'Z unrelated-android-')
  ])
    assert.throws(() => verifySampleLog(log, reports))
})

test('hosted iOS checks bind both unsigned reports to the GitHub runner and comparison log', t => {
  const { api, jobs, logs, artifacts, samples } = setup(t, true)
  const collect = () => collectReports({ ...input, platform: 'ios' }, api)
  const { files, summary } = collect()
  assert.deepEqual([...files.keys()], ['ios-first.json', 'ios-second.json'])
  assert.deepEqual(Object.keys(summary.digests), ['todos', 'notes'])
  assert.equal(summary.workflow, 'exact3-ios-rehearsal.yml')
  for (const product of ['todos', 'notes'])
    assert.equal(
      summary.digests[product],
      JSON.parse(files.get('ios-first.json')).products[product].digest
    )
  assert.throws(() => collectReports(input, api))
  logs[1] = '2026-12-30T05:00:19.3435321Z ' + logs[1] + '\r'
  assert.deepEqual(collect().summary.digests, summary.digests)
  for (const [object, key, change] of [
    [jobs[1], 'runner_name', 'replacement'],
    [artifacts[1], 'digest', 'sha256:' + hash('other')],
    [samples, 0, samples[1]],
    [samples, 1, ''],
    [samples, 1, samples[1] + '\n' + samples[1]],
    [logs, 0, 'stale report'],
    [logs, 1, 'other comparison'],
    [logs, 2, 'missing Notes'],
    [logs, 2, logs[2] + '0'],
    [logs, 2, logs[2] + '\n' + logs[2]]
  ]) {
    const before = object[key]
    object[key] = change
    assert.throws(collect)
    object[key] = before
  }
})

const attachedChecks = t => {
  const { api, jobs, metadata, samples } = setup(t, true)
  metadata.check_suite_id = 250
  const summary = {
    ...jobs[0],
    id: 13,
    name: '🧾 QA Summary (🎉 All checks passed)',
    head_branch: 'timeline',
    html_url: 'https://github.com/vezham-labs/vx-fe-exact/runs/13',
    check_run_url:
      'https://api.github.com/repos/vezham-labs/vx-fe-exact/check-runs/13',
    started_at: '2026-12-29T23:43:53Z',
    completed_at: '2026-12-29T23:43:53Z',
    runner_id: null,
    runner_name: null,
    runner_group_id: null,
    runner_group_name: null,
    steps: [],
    labels: []
  }
  const scheduled = {
    ...summary,
    id: 14,
    html_url: summary.html_url.replace('/13', '/14'),
    check_run_url: summary.check_run_url.replace('/13', '/14'),
    started_at: '2026-12-30T02:58:35Z',
    completed_at: '2026-12-30T02:58:35Z'
  }
  const checks = [summary, scheduled].map(job => ({
    ...job,
    check_suite: { id: metadata.check_suite_id },
    app: { slug: 'github-actions' },
    details_url: job.html_url,
    output: { title: job.name }
  }))
  const collect = (rows, count = rows.length, blockedOut) =>
    collectReports({ ...input, platform: 'ios', blockedOut }, path => {
      if (path === root + '/attempts/' + attempt + '/jobs')
        return Buffer.from(JSON.stringify({ total_count: count, jobs: rows }))
      const check = checks.find(row => path === 'check-runs/' + row.id)
      if (check) return Buffer.from(JSON.stringify(check))
      return api(path)
    })
  return { jobs, summary, scheduled, checks, collect, samples }
}

test('push and scheduled QA checks cannot replace the three workflow jobs', t => {
  const { jobs, summary, scheduled, checks, collect } = attachedChecks(t)
  const normal = collect(jobs).summary
  const withCheck = collect([jobs[0], summary, ...jobs.slice(1)]).summary
  assert.deepEqual(withCheck, { ...normal, qaSummaries: [summary.id] })
  const both = [jobs[0], summary, jobs[1], scheduled, jobs[2]]
  assert.deepEqual(collect(both).summary, { ...normal, qaSummaries: [13, 14] })
  assert.throws(() => collect([...both, scheduled]))
  assert.throws(() =>
    collect([
      ...both,
      { ...jobs[1], id: 15, runner_id: 44, runner_name: 'unexpected' }
    ])
  )
  for (const patch of [
    { app: { slug: 'other' } },
    { check_suite: { id: 251 } },
    { head_sha: 'c'.repeat(40) },
    { details_url: 'other' },
    { output: { title: 'other' } },
    { conclusion: 'failure' },
    { started_at: summary.started_at }
  ]) {
    const original = checks[1]
    checks[1] = { ...original, ...patch }
    assert.throws(() => collect(both))
    checks[1] = original
  }
  assert.throws(() => collect([jobs[0], summary, jobs[2]]))
  assert.throws(() => collect([...jobs, summary, { ...summary, id: 14 }]))
  assert.throws(() => collect(jobs, 4))
  assert.throws(() => collect([...jobs, summary], 3))
  for (const patch of [
    { name: 'other' },
    { name: 'compare' },
    { status: 'queued' },
    { conclusion: 'failure' },
    { id: jobs[2].id },
    { head_sha: 'a'.repeat(40) },
    { head_branch: 'main' },
    { run_id: 100 },
    { run_attempt: Number(attempt) + 1 },
    { runner_id: 88 },
    { runner_name: 'other' },
    { runner_group_id: 0 },
    { runner_group_name: 'other' },
    { labels: ['macos-26'] },
    { steps: [{ name: 'build' }] },
    { html_url: 'other' },
    { check_run_url: 'other' },
    { completed_at: null },
    { started_at: 'invalid', completed_at: 'invalid' }
  ])
    assert.throws(() => collect([...jobs, { ...summary, ...patch }]))
})

test('an authenticated release failure preserves a comparison but always blocks verification', t => {
  const { jobs, summary, scheduled, checks, collect, samples } =
    attachedChecks(t)
  const normal = collect([...jobs, summary])
  const failed = {
    ...scheduled,
    name: '🧾 Release Summary (❌ Release Failed)',
    conclusion: 'failure'
  }
  const rows = [...jobs, summary, failed]
  const out = join(scratch(t), 'diagnostics')
  const retain = () => collect(rows, rows.length, out)
  // vx-bot/NOTE: A different check with the same ID cannot authorize a diagnostic.
  assert.throws(retain)
  checks[1] = { ...checks[1], ...failed, output: { title: failed.name } }
  for (const [object, key, change] of [
    [failed, 'conclusion', 'success'],
    [failed, 'steps', [{ name: 'release' }]],
    [failed, 'runner_id', 99],
    [jobs[1], 'conclusion', 'failure'],
    [checks[1], 'check_suite', { id: 251 }],
    [checks[1], 'conclusion', 'success'],
    [samples, 0, 'missing digest']
  ]) {
    const original = object[key]
    object[key] = change
    assert.throws(retain)
    object[key] = original
  }
  assert.equal(existsSync(out), false)
  assert.throws(() => collect(rows), /release verification is blocked/)
  assert.throws(retain, /release verification is blocked/)
  assert.deepEqual(readdirSync(out).sort(), [
    'blocked-comparison.json',
    'ios-first.json',
    'ios-second.json'
  ])
  const path = join(out, 'blocked-comparison.json')
  assert.equal(statSync(path).mode & 0o077, 0)
  assert.deepEqual(JSON.parse(readFileSync(path)), {
    status: 'blocked',
    failedReleaseChecks: [
      {
        id: failed.id,
        url: failed.html_url,
        conclusion: 'failure',
        completedAt: failed.completed_at
      }
    ],
    comparison: normal.summary
  })
  for (const [name, raw] of normal.files)
    assert.equal(readFileSync(join(out, name), 'utf8'), raw)
  assert.throws(retain, /EEXIST/)
})

test('a check attached during download invalidates the entire review', t => {
  const { api } = setup(t, true)
  const blockedOut = join(scratch(t), 'changed')
  let calls = 0
  assert.throws(
    () =>
      collectReports({ ...input, platform: 'ios', blockedOut }, path => {
        const raw = api(path)
        if (path !== root + '/attempts/' + attempt + '/jobs' || ++calls === 1)
          return raw
        const listing = JSON.parse(raw)
        listing.jobs.push({ id: 19, name: 'late check' })
        listing.total_count++
        return Buffer.from(JSON.stringify(listing))
      }),
    /jobs changed during verification/
  )
  assert.equal(calls, 2)
  assert.equal(existsSync(blockedOut), false)
})

test('hosted verification saves four checked Mac reports once, without unpacking the archives', t => {
  const { api } = setup(t)
  const result = collectReports(input, api)
  const out = join(scratch(t), 'review')
  saveReports(out, result)
  assert.throws(() => saveReports(out, result), /EEXIST/)
  assert.equal(readdirSync(out).length, 5)
  assert.deepEqual(
    JSON.parse(readFileSync(join(out, 'verification.json'))),
    result.summary
  )
  for (const [file, digest] of Object.entries(result.summary.reports)) {
    const path = join(out, file)
    assert.equal(hash(readFileSync(path)), digest)
    assert.equal(statSync(path).mode & 0o077, 0)
  }
  assert.equal(result.summary.archives.length, 4)
  assert.deepEqual(Object.keys(result.summary.digests), ['todos', 'notes'])
})

test('hosted verification rejects mixed runs, wrong runners and altered report sources', t => {
  const { api, metadata, jobs, artifacts, logs } = setup(t)
  for (const [object, key, changed] of [
    [metadata, 'head_sha', 'a'.repeat(40)],
    [metadata, 'path', '.github/workflows/qa.yml'],
    [metadata, 'head_branch', 'other'],
    [metadata, 'status', 'queued'],
    [metadata, 'conclusion', 'failure'],
    [metadata, 'run_attempt', 2],
    [metadata, 'repository', { id: 95, full_name: 'example/fork' }],
    [jobs[1], 'runner_id', jobs[0].runner_id],
    [jobs[0], 'runner_name', jobs[1].runner_name],
    [jobs[0], 'run_attempt', 1],
    [jobs[2], 'conclusion', 'failure'],
    [jobs[0], 'run_id', 17],
    [artifacts[0], 'digest', 'sha256:' + hash('changed')],
    [artifacts[0], 'expired', true],
    [artifacts[0].workflow_run, 'head_repository_id', 12],
    [artifacts[0].workflow_run, 'id', 17],
    [artifacts[0], 'name', artifacts[1].name],
    [logs, 1, 'wrong report hash']
  ]) {
    const original = object[key]
    object[key] = changed
    assert.throws(() => collectReports(input, api))
    object[key] = original
  }
  let seen = 0
  assert.throws(() =>
    collectReports(input, path => {
      if (path === root && ++seen === 2) metadata.run_attempt++
      return api(path)
    })
  )
  assert.equal(seen, 2)
})

test('unexpected, repeated, linked and noncanonical archive contents are rejected', () => {
  const name = 'report.json'
  const file = [name, '{}\n', false]
  for (const files of [
    [file, ['extra', 'text', false]],
    [],
    [file, file],
    [file, ['extra.json', '{}\n', false]],
    [['replaced.json', '{}\n', false]],
    [[name, serializeReport({ large: 'x'.repeat(1024 * 1024) }), false]],
    [['../' + name, '{}\n', false]],
    [[name, '{}\n', true]],
    [[name, '{}', false]]
  ]) {
    const bytes = zip(files)
    assert.throws(() => readReports(bytes, [name]))
  }
})

test('report selection enforces exact names and product order regardless of ZIP order', () => {
  const entries = ['notes.json', 'todos.json'].map(name => [
    name,
    serializeReport({ name }),
    false
  ])
  const bytes = zip(entries)
  assert.deepEqual(readReports(bytes, ['todos.json', 'notes.json']), [
    { name: 'todos.json' },
    { name: 'notes.json' }
  ])
  assert.throws(
    () => readReports(zip(entries.slice(1)), ['todos.json', 'notes.json']),
    /Unexpected report files/
  )
  const names = ['todos.json', 'notes.json', 'crm.json']
  const third = ['crm.json', serializeReport({ name: 'crm.json' }), false]
  const batch = zip([third, ...entries])
  assert.deepEqual(
    readReports(batch, names),
    names.map(name => ({ name }))
  )
  assert.throws(
    () => readReports(batch, names.slice(0, 2)),
    /Unexpected report files/
  )
  assert.throws(() => readReports(bytes, names), /Unexpected report files/)
  assert.throws(
    () =>
      readReports(
        zip([...entries, third, ['fourth.json', serializeReport({}), false]]),
        [...names, 'fourth.json']
      ),
    /Invalid report ZIP/
  )
  assert.throws(
    () => readReports(Buffer.alloc(8 * 1024 * 1024 + 1), ['todos.json']),
    /Invalid report archive/
  )
})

test('invalid selection is refused before using GitHub', () => {
  let calls = 0
  for (const fields of [
    { platform: 'ios-simulator' },
    { run: '../1' },
    { attempt: 'latest' },
    { commit: 'HEAD' }
  ]) {
    assert.throws(() => collectReports({ ...input, ...fields }, () => calls++))
  }
  assert.equal(calls, 0)
})

const browserFixture = () => {
  const results = []
  const products = {}
  for (const [product, states] of Object.entries({
    todos: ['empty', 'open', 'complete', 'offline page'],
    notes: ['empty', 'edit', 'read', 'offline page'],
    crm: [
      'directory',
      'empty search',
      'detail',
      'conflict',
      'Spanish conflict',
      'offline page'
    ]
  })) {
    const digest = hash(product)
    products[product] = { normalized: digest }
    for (const state of states)
      for (const width of [320, 1366])
        for (const colorScheme of ['dark', 'light'])
          results.push({
            product,
            digest,
            width,
            state,
            colorScheme,
            passed: 25,
            violations: [],
            incomplete: [],
            overflow: 0
          })
  }
  const raw = serializeReport({ products })
  const files = new Map(
    ['first', 'second'].map(slot => ['pilot-web-' + slot + '.json', raw])
  )
  const reports = Object.fromEntries(
    [...files.keys()].map(name => [name, hash(raw)])
  )
  return {
    hosted: { files, summary: { platform: 'web', reports } },
    scan: { results, chromium: '158.0.8127.18', axe: '4.14.0' }
  }
}

test('retain all browser states alongside matching hosted web builds and surface incomplete rules', t => {
  const { hosted, scan } = browserFixture()
  scan.results[0].incomplete = ['color-contrast']
  const result = withBrowserChecks(hosted, scan)
  const out = join(scratch(t), 'web')
  saveReports(out, result)
  const summary = JSON.parse(readFileSync(join(out, 'verification.json')))
  const bytes = readFileSync(join(out, 'local-accessibility.json'))
  assert.deepEqual(JSON.parse(bytes), scan)
  assert.equal(summary.reports['local-accessibility.json'], hash(bytes))
  assert.deepEqual(summary.localAccessibility, { states: 56, incomplete: 1 })
  assert.equal(hosted.files.size, 2)
})

test('a different build in either web slot invalidates the browser evidence', () => {
  for (const name of ['pilot-web-first.json', 'pilot-web-second.json']) {
    const { hosted, scan } = browserFixture()
    const file = JSON.parse(hosted.files.get(name))
    file.products.notes.normalized = hash('old notes')
    const raw = serializeReport(file)
    hosted.files.set(name, raw)
    assert.throws(() => withBrowserChecks(hosted, scan))
    hosted.summary.reports[name] = hash(raw)
    assert.throws(
      () => withBrowserChecks(hosted, scan),
      /notes browser payload differs/
    )
  }
})

test('require CRM layout, language and conflict coverage against both builds', () => {
  const { hosted, scan } = browserFixture()
  const without = pick => ({
    ...scan,
    results: scan.results.filter(row => !pick(row))
  })
  for (const omitted of [
    row => row.product === 'crm',
    row => row.state === 'Spanish conflict',
    row =>
      row.product === 'crm' && row.width === 320 && row.colorScheme === 'dark'
  ])
    assert.throws(
      () => withBrowserChecks(hosted, without(omitted)),
      /Missing browser states/
    )
  for (const slot of ['first', 'second']) {
    const original = browserFixture().hosted
    const name = 'pilot-web-' + slot + '.json'
    const report = JSON.parse(original.files.get(name))
    report.products.crm.normalized = hash('other CRM build')
    const raw = serializeReport(report)
    original.files.set(name, raw)
    original.summary.reports[name] = hash(raw)
    assert.throws(
      () => withBrowserChecks(original, scan),
      /crm browser payload differs/
    )
  }
})

test('reject mismatched and incomplete browser coverage before writing a release review', () => {
  for (const change of [
    ({ hosted }) => (hosted.summary.platform = 'android'),
    ({ scan }) => scan.results.pop(),
    ({ scan }) => (scan.results[0] = scan.results[1]),
    ({ scan }) => (scan.results[0].state = 'edit'),
    ({ scan }) => (scan.results[0].width = '320'),
    ({ scan }) => (scan.results[0].digest = hash('wrong site')),
    ({ scan }) => (scan.results[0].overflow = 1),
    ({ scan }) => (scan.results[0].passed = 0),
    ({ scan }) => (scan.results[0].violations = ['label'])
  ]) {
    const entry = browserFixture()
    change(entry)
    assert.throws(() => withBrowserChecks(entry.hosted, entry.scan))
  }
})
