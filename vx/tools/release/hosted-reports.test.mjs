import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import { runInfo, serializeReport } from './exact3-evidence.mjs'
import {
  fromBuild,
  repoRun,
  sampleReport,
  scratch
} from './exact3-mac-fixtures.mjs'
import { hash } from './exact3-payload.mjs'
import { collectReports, readReports, saveReports } from './hosted-reports.mjs'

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
        z.writestr(entry, text)
sys.stdout.buffer.write(raw.getvalue())`
    ],
    { input: JSON.stringify(entries), stdio: 'pipe' }
  )

const commit = repoRun.GITHUB_SHA
const run = repoRun.GITHUB_RUN_ID
const attempt = repoRun.GITHUB_RUN_ATTEMPT
const input = { platform: 'macos', commit, run, attempt }
const root = 'runs/' + run
const setup = t => {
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
    path: '.github/workflows/exact3-mac-compare.yml',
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
      const bytes = zip([[name, text, false]])
      const id = artifacts.length + 1
      archives['artifacts/' + id + '/zip'] = bytes
      artifacts.push({
        id,
        name: ['exact3-mac', product, slot, attempt, commit].join('-'),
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
      logs.push(
        'Build SHA-256 ' + report.digest,
        slot + ' JSON SHA-256 ' + hash(text)
      )
    }
  }
  const routes = {
    [root]: metadata,
    [root + '/attempts/' + attempt + '/jobs']: { total_count: 3, jobs },
    [root + '/artifacts?per_page=100']: { total_count: 4, artifacts }
  }
  const api = path => {
    if (path === 'jobs/12/logs') return Buffer.from(logs.join('\n'))
    if (archives[path]) return archives[path]
    assert(routes[path], 'Unexpected GitHub request')
    return Buffer.from(JSON.stringify(routes[path]))
  }
  return { api, metadata, artifacts, jobs, logs }
}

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
    [file, file],
    [['../' + name, '{}\n', false]],
    [[name, '{}\n', true]],
    [[name, '{}', false]]
  ]) {
    const bytes = zip(files)
    assert.throws(() => readReports(bytes, [name]))
  }
})

test('invalid selection is refused before using GitHub', () => {
  let calls = 0
  for (const fields of [
    { platform: 'ios' },
    { run: '../1' },
    { attempt: 'latest' },
    { commit: 'HEAD' }
  ]) {
    assert.throws(() => collectReports({ ...input, ...fields }, () => calls++))
  }
  assert.equal(calls, 0)
})
