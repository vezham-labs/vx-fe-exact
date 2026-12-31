import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { parse } from 'yaml'

import { hash } from '../native-kit/exact3-payload.mjs'
import {
  compare,
  runInfo,
  serializeReport,
  verifyLocalRollback
} from './exact3-evidence.mjs'
import {
  fromBuild,
  noteProbes,
  repoRun,
  sampleReport,
  scratch
} from './exact3-mac-fixtures.mjs'
import { compareRecovery, restoreClient } from './exact3-notes-pair.mjs'
import { openRestore, verifyRestore } from './exact3-notes-restore.mjs'

const root = resolve(import.meta.dirname, '../../..')
const flow = name =>
  parse(
    readFileSync(
      join(root, '.github/workflows/exact3-' + name + '.yml'),
      'utf8'
    )
  )
const workflow = flow('notes-rollback')
const commit = repoRun.GITHUB_SHA
const sample = t => {
  const proof = sampleReport(t, 'notes')
  const record = slot => ({
    ...fromBuild(proof, slot),
    run: runInfo(repoRun, slot, commit)
  })
  return [
    {
      ...record('first'),
      rollback: {
        restore: restoreClient.executable,
        restoreBundle: restoreClient.bundle,
        steps: 73,
        launches: noteProbes()
      }
    },
    record('second')
  ]
}
test('only the protected first Notes job may read the prior client and only the reports may leave the jobs', () => {
  assert.deepEqual(Object.keys(workflow.on), ['workflow_dispatch'])
  assert.deepEqual(workflow.permissions, { contents: 'read' })
  const { first, second, compare: review } = workflow.jobs
  assert.equal(first.environment, 'exact3-notes-recovery')
  assert.equal(first['runs-on'], 'xcode-27')
  assert.match(first.if, /github\.repository == 'vezham-labs\/vx-fe-exact'/)
  assert.match(first.if, /refs\/heads\/timeline/)
  assert.match(first.if, /github.sha == inputs.commit/)
  assert.equal(second.uses, './.github/workflows/exact3-mac-sample.yml')
  assert.equal(second.secrets, undefined)
  assert.deepEqual(second.with, {
    slot: 'second',
    product: 'notes',
    commit: '${{ inputs.commit }}'
  })
  const worker = flow('mac-sample').jobs.sample
  const [retrieve, ...rest] = first.steps
  assert.equal(retrieve.if, "runner.environment == 'github-hosted'")
  assert.deepEqual(retrieve.env, {
    GH_TOKEN: '${{ secrets.VX_NOTES_RESTORE_READ }}'
  })
  assert.match(retrieve.run, /RUNNER_ENVIRONMENT" = github-hosted/)
  assert.match(retrieve.run, /vezham-labs\/vx-native-builds/)
  assert.match(retrieve.run, /--jq '\.private'/)
  assert.match(retrieve.run, /--pattern notes-restore\.gz/)
  assert.doesNotMatch(
    JSON.stringify([rest, review, second, worker]),
    /secrets\.|GH_TOKEN/
  )
  for (const step of [...first.steps, ...review.steps]) {
    if (step.uses) assert.match(step.uses, /@[a-f0-9]{40}$/)
    if (step.run)
      assert.equal(spawnSync('/bin/bash', ['-n', '-c', step.run]).status, 0)
  }
  const script = join(root, 'vx/tools/native/prepare-exact3-mac.sh')
  assert.equal(spawnSync('/bin/bash', ['-n', script]).status, 0)
  const prepare = job =>
    job.steps.filter(
      s =>
        s.with?.repository === 'expo/exact' ||
        s.run?.includes('prepare-exact3-mac.sh')
    )
  assert.equal(prepare(first).length, 2)
  assert.deepEqual(prepare(first), prepare(worker))
  const unpack = rest.find(s => s.run?.includes('notes-restore.mjs open'))
  assert.equal(
    unpack.env.VX_NOTES_PACKAGE_SHA256,
    '${{ vars.VX_NOTES_PACKAGE_SHA256 }}'
  )
  const proof = rest.find(s => s.id === 'proof')
  assert.match(proof.run, /notes --hosted-notes-rollback$/)
  assert.equal(proof.env.VX_MAC_SLOT, 'first')
  assert.equal(
    proof.env.NOTES_MAC_APP,
    '${{ runner.temp }}/notes-private/Vezham Notes.app'
  )
  assert.equal(first.outputs.report, '${{ steps.proof.outputs.report }}')
  const uploads = rest.filter(s =>
    s.uses?.startsWith('actions/upload-artifact@')
  )
  assert.equal(uploads.length, 1)
  assert.equal(uploads[0].with.path, '${{ runner.temp }}/exact3-first.json')
  assert.equal(uploads[0].with.path, proof.env.VX_MAC_REPORT)
  assert.deepEqual(review.needs, ['first', 'second'])
  assert.equal(review.if, 'always()')
})

test('a hosted recovery requires both unique builds and the complete pinned first-slot rollback', t => {
  const [a, b] = sample(t)
  assert.equal(compareRecovery(commit, a, b, repoRun), b.digest)
  assert.equal(compareRecovery(commit, a, b), b.digest)
  assert.throws(() => compare('notes', commit, a, b, repoRun))
  assert.throws(() => verifyLocalRollback('notes', a))
  for (const alter of [
    x => {
      delete x.rollback
    },
    x => {
      delete x.run
    },
    x => {
      x.run.attempt = '5'
    },
    x => {
      x.run.slot = 'second'
    },
    x => {
      x.rollback.steps = 72
    },
    x => {
      x.rollback.launches.splice(2, 1)
    },
    x => {
      x.rollback.restore = hash('other')
    },
    x => {
      x.rollback.restoreBundle = hash('altered')
    },
    x => {
      x.rollback.extra = 'not expected'
    },
    x => {
      x.buildId = b.buildId
    },
    x => {
      delete x.buildId
    },
    x => {
      x.product = 'todos'
    },
    x => {
      x.toolchain.sdk = 'other'
    },
    x => {
      x.payload[0].size++
    }
  ]) {
    const copy = structuredClone(a)
    alter(copy)
    assert.throws(() => compareRecovery(commit, copy, b, repoRun))
  }
  assert.throws(() =>
    compareRecovery(commit, a, { ...b, rollback: a.rollback })
  )
  assert.throws(() => compareRecovery(commit, a, { ...b, run: null }))
  assert.throws(() =>
    compareRecovery(commit, a, b, {
      ...repoRun,
      GITHUB_REF: 'refs/heads/other'
    })
  )
})

test('the Notes summary checks job outcomes, current attempt and both exact saved files', t => {
  const [a, b] = sample(t)
  const dir = scratch(t)
  const file = join(dir, 'summary')
  const step = workflow.jobs.compare.steps.at(-1)
  assert.equal(step.env.FIRST, '${{ needs.first.outputs.report }}')
  assert.equal(step.env.SECOND, '${{ needs.second.outputs.report }}')
  const job = changes =>
    spawnSync('/bin/bash', ['-c', step.run], {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...repoRun,
        PATH: process.env.PATH,
        GITHUB_ACTIONS: 'true',
        GITHUB_STEP_SUMMARY: file,
        COMMIT: commit,
        FIRST: JSON.stringify(a),
        SECOND: JSON.stringify(b),
        FIRST_STATUS: 'success',
        SECOND_STATUS: 'success',
        ...changes
      }
    })
  for (const change of [
    { FIRST_STATUS: 'skipped' },
    { SECOND_STATUS: 'cancelled' },
    { GITHUB_RUN_ATTEMPT: '4' },
    { SECOND: JSON.stringify(a) }
  ])
    assert.notEqual(job(change).status, 0)
  assert(!existsSync(file))
  const result = job({})
  assert.equal(result.status, 0, result.stderr)
  const summary = readFileSync(file, 'utf8')
  assert.match(summary, /73 recovery steps across 12 launches/)
  const files = [a, b].map((report, i) => {
    const target = join(dir, i + '.json')
    const content = serializeReport(report)
    assert(summary.includes(hash(content)))
    writeFileSync(target, content)
    return target
  })
  const offline = () =>
    spawnSync(
      process.execPath,
      [join(import.meta.dirname, 'exact3-notes-pair.mjs'), commit, ...files],
      { env: { GITHUB_ACTIONS: 'false' }, encoding: 'utf8' }
    )
  assert.equal(offline().stdout.trim(), summary.trim())
  writeFileSync(files[1], JSON.stringify(b))
  assert.notEqual(offline().status, 0)
})

test('the private package and destination are validated before extraction or execution', t => {
  const dir = scratch(t)
  const app = join(dir, 'Notes.app')
  const archive = join(dir, 'asset.gz')
  writeFileSync(archive, 'not an app')
  const digest = hash('not an app')
  const link = join(dir, 'link.zip')
  symlinkSync(archive, link)
  assert.throws(() => openRestore(archive, undefined, app))
  assert.throws(
    () => openRestore(archive, hash('changed'), app),
    /Wrong private/
  )
  assert.throws(() => openRestore(link, digest, app), /standalone/)
  assert(!existsSync(app))
  const short = gzipSync(Buffer.from('truncated'))
  writeFileSync(archive, short)
  assert.throws(
    () => openRestore(archive, hash(short), app),
    /Incomplete private client/
  )
  assert(!existsSync(app))
  writeFileSync(archive, 'not an app')
  mkdirSync(app)
  const original = join(app, 'preserve')
  writeFileSync(original, 'original')
  assert.throws(() => openRestore(archive, digest, app), /EEXIST/)
  assert.throws(() => verifyRestore(app), /Wrong Notes restore bundle/)
  assert.equal(readFileSync(original, 'utf8'), 'original')
})

test('never pack a private client into the public checkout or a hosted job', t => {
  const call = (dir, ci) =>
    spawnSync(
      process.execPath,
      [join(import.meta.dirname, 'exact3-notes-restore.mjs'), 'pack', dir],
      { env: { GITHUB_ACTIONS: ci }, encoding: 'utf8' }
    )
  const local = call(join(root, 'unapproved-notes-private'), 'false')
  assert.notEqual(local.status, 0)
  assert.match(local.stderr, /outside the checkout/)
  const folder = join(scratch(t), 'hosted')
  const hosted = call(folder, 'true')
  assert.notEqual(hosted.status, 0)
  assert.match(hosted.stderr, /GITHUB_ACTIONS/)
  assert(!existsSync(folder))
})
