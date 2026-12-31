import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { release } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'

import { notesBinary } from '../../../apps/notes-native/exact3/mac-client.mjs'
import { startLab } from '../../../apps/todos-native/exact3/connected/lab.mjs'
import { macBinary } from '../../../apps/todos-native/exact3/connected/mac-test.mjs'
import { writeDatabase } from '../../../apps/todos-native/exact3/connected/migrate.mjs'
import { withMacControl } from '../native-kit/exact3-control.mjs'
import { apps, digest, hash, manifest } from '../native-kit/exact3-payload.mjs'
import { withRecoveryCopy } from '../native-kit/exact3-recovery.mjs'
import { stageConnected, stageNotes } from '../native-kit/exact3-stage.mjs'
import { env } from '../native-kit/exact3.mjs'
import { openApiCompatibility } from './exact3-archive.mjs'
import { retained } from './exact3-mac-inputs.mjs'
import {
  checkLayout,
  schedule,
  startArchives,
  summarize
} from './mac-start-metrics.mjs'
import {
  probeStart,
  releaseSchedule,
  summarizeRelease
} from './mac-start-probe.mjs'

const root = resolve(import.meta.dirname, '../../..')
const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
const inputs = (folder, client) => {
  const notes = client === 'notes'
  const stage = notes ? stageNotes : stageConnected
  const expected = mkdtempSync(join(folder, client + '-source-'))
  stage(expected)
  const files = manifest(expected)
  const dir = notes
    ? join(root, 'apps/notes-native/target/exact3/macos')
    : (process.env.VX_TODOS_MAC_STAGE ??
      join(root, 'apps/todos-native/target/exact3/connected-macos/macos'))
  assert(isAbsolute(dir))
  for (const { file, sha256 } of files)
    assert.equal(
      digest(join(dir, file)),
      sha256,
      'Stale ' + client + ' input: ' + file
    )
  const report = JSON.parse(readFileSync(join(dir, 'build.json'), 'utf8'))
  const app = join(dir, '.exact/build/macos', apps[client].executable + '.app')
  assert.equal(report.verdict, 'pass')
  assert.equal(report.result.bundle, app)
  assert.equal(report.result.flavor, 'development')
  assert.equal(report.result.target, 'macos')
  assert.equal(report.result.release, false)
  const plan = digest(join(app, 'Contents/Resources/plan.bin'))
  assert.equal(report.result.plan_digest, plan)
  const binary = notes ? notesBinary(app) : macBinary(app)
  return {
    binary,
    proof: {
      inputs: hash(JSON.stringify(files)),
      plan,
      bundle: hash(JSON.stringify(manifest(app)))
    }
  }
}
const archives = startArchives(env, process.argv.slice(2))
if (archives)
  for (const key of ['TODO_API_BIN', 'TODO_RESTORE_MAC', 'NOTES_MAC_APP']) {
    assert(
      env[key] && isAbsolute(env[key]),
      'Set ' + key + ' to an absolute fixture path'
    )
  }
const inspect = folder => {
  const api = digest(env.TODO_API_BIN)
  const client = product => {
    if (!archives) return inputs(folder, product)
    const archive = archives[product]
    const work = mkdtempSync(join(folder, product + '-optimized-'))
    const reference = product === 'todos' ? archives.compatibility : undefined
    const build = retained(product, archive, work, reference?.originalApi)
    const compatibility =
      reference && openApiCompatibility(build, reference, api)
    return {
      work,
      build,
      proof: {
        commit: build.commit,
        originalBuildId: build.buildId,
        ...(compatibility && { compatibility }),
        rollbackFile: archive.expected,
        inputs: hash(JSON.stringify(build.inputs)),
        bundle: hash(JSON.stringify(build.payload)),
        plan: build.payload.find(
          row => row.file === 'Contents/Resources/plan.bin'
        ).sha256
      }
    }
  }
  const todos = client('todos')
  const notes = client('notes')
  return {
    todos,
    notes,
    source: {
      flavor: archives ? 'release' : 'development',
      revision: git(root, 'rev-parse', 'HEAD'),
      exact: git(env.EXACT_ROOT, 'rev-parse', 'HEAD'),
      clean: [root, env.EXACT_ROOT].every(
        cwd => !git(cwd, 'status', '--porcelain')
      ),
      api,
      darwin: release(),
      arch: process.arch,
      todos: todos.proof,
      notes: notes.proof
    }
  }
}
const launch = async (folder, lab, client, binary, phase) => {
  const notes = client === 'notes'
  const home = mkdtempSync(join(folder, client + '-'))
  const database = join(home, 'store.sqlite')
  if (!notes) writeDatabase(database, [])
  const extra = notes
    ? { VX_NOTES_DATABASE: database }
    : { VX_TODO_DATABASE: database, VX_TODO_PORT: lab.port }
  const control = notes ? 'new' : 'alice-north'
  const testId = notes ? 'body' : 'new-todo'
  const draft = 'f' + randomBytes(10).toString('hex').slice(1)
  if (phase) return probeStart(home, binary, extra, client, phase, draft)
  return withMacControl(
    home,
    binary,
    extra,
    async ({ send, waitFor, start }) => {
      await waitFor(
        notes
          ? ['On this device', 'New note', 'No notes here yet.']
          : ['Signed out', 'Alice · North']
      )
      checkLayout(await send('layout', { testId: control }), control)
      const controlMs = performance.now() - start
      await send('press', { testId: control })
      await waitFor(
        notes
          ? ['New note', 'Cancel', 'Save']
          : [
              'Alice · North',
              'Local workspace',
              '0 left · 0 queued · revision 0'
            ]
      )
      checkLayout(await send('layout', { testId }), testId)
      const editorMs = performance.now() - start
      const edits = []
      let firstInputMs
      for (let i = 1; i <= draft.length; i++) {
        const text = draft.slice(0, i)
        const begin = performance.now()
        await send('type', { testId, text })
        await waitFor([text], 3000)
        const end = performance.now()
        edits.push(end - begin)
        firstInputMs ??= end - start
      }
      const frameMs = (await send('metrics')).launch_ms
      // vx-bot/NOTE: Exact falls back to elapsed time until the first frame has been recorded.
      assert.equal(
        (await send('metrics')).launch_ms,
        frameMs,
        'Unsettled first frame'
      )
      console.log(client, 'accepted input in', Math.round(firstInputMs), 'ms')
      return { client, frameMs, controlMs, editorMs, firstInputMs, edits }
    }
  )
}
const collect = async (folder, binary) => {
  const site = join(folder, 'empty')
  mkdirSync(site)
  const lab = await startLab(folder, site, site, true)
  try {
    const rows = []
    const plan = archives
      ? releaseSchedule
      : schedule.map(client => ({ client }))
    await plan.reduce(
      (prior, { client, phase }) =>
        prior.then(async () => {
          rows.push(await launch(folder, lab, client, binary[client], phase))
        }),
      Promise.resolve()
    )
    assert.deepEqual(lab.accounts.operations, [])
    return rows
  } finally {
    await lab.stop()
  }
}
// vx-bot/NOTE: Prepare and sign both temporary copies before timing. Never launch the retained originals or count a measurement as a new build.
const measure = async (folder, { todos, notes }) => {
  if (!archives)
    return collect(folder, { todos: todos.binary, notes: notes.binary })
  return withRecoveryCopy(todos.work, todos.build, 'todos', todoApp =>
    withRecoveryCopy(notes.work, notes.build, 'notes', notesApp =>
      collect(folder, {
        todos: macBinary(todoApp),
        notes: notesBinary(notesApp)
      })
    )
  )
}
const output = process.env.VX_MAC_START_REPORT
assert(
  output && isAbsolute(output),
  'Set VX_MAC_START_REPORT to a new absolute report path'
)
const folder = mkdtempSync('/private/tmp/vx-start-')
try {
  const clients = inspect(folder)
  const { source } = clients
  const rows = await measure(folder, clients)
  const medians = archives ? summarizeRelease(rows) : summarize(rows)
  assert.deepEqual(
    inspect(folder).source,
    source,
    'Inputs changed during measurement'
  )
  writeFileSync(
    output,
    JSON.stringify({ source, rows, medians }, null, 2) + '\n',
    { flag: 'wx', mode: 0o600 }
  )
  console.log(
    source.clean ? 'Clean checkouts' : 'Exploratory run with local changes'
  )
  console.table(medians)
} finally {
  rmSync(folder, { recursive: true, force: true })
}
